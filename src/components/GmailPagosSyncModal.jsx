import { useState, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Mail,
  X,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  CreditCard,
  Shield,
  FileText,
  Paperclip,
  Image as ImageIcon,
  Award,
  Loader2,
  LogOut,
  Check,
  SlidersHorizontal,
  Tag,
  Repeat,
} from "lucide-react";
import {
  getOrRequestGmailReadAccessToken,
  hasCachedGmailReadToken,
  clearCachedGmailAccessToken,
  triggerGmailReadRedirectAuth,
} from "../firebase";
import {
  buscarPagosProveedoresEnGmail,
  aplicarPagoDetectadoDesdeGmail,
  PRESETS_PROVEEDOR_EMAIL,
} from "../lib/gmailPagosProveedores";
import { updateContrato, updateSeguro, updateCategoriaGasto } from "../lib/db";
import { formatearSaldoLealtad } from "../lib/programasLealtad";

function formatMoney(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function GoogleLogoSvg() {
  return (
    <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

const OPCIONES_DIAS = [
  { value: 15, label: "15 días" },
  { value: 30, label: "30 días" },
  { value: 60, label: "60 días" },
  { value: 90, label: "90 días" },
];

function sugerirReglaParaItem(item, tipo) {
  const texto = [item?.nombre, item?.proveedor, item?.aseguradora, item?.categoria]
    .filter(Boolean)
    .join(" ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  for (const preset of PRESETS_PROVEEDOR_EMAIL) {
    const tokens = preset.remitente
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (tokens.some((tk) => tk.length >= 4 && texto.includes(tk))) {
      return {
        remitente: preset.remitente,
        palabrasClave: preset.palabrasClave,
        usarMontoCorreo: preset.usarMontoCorreo,
      };
    }
  }

  const base = String(item?.proveedor || item?.aseguradora || item?.nombre || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9@.\s-]/g, " ")
    .trim();
  const primeraPalabra = base.split(/\s+/).find((w) => w.length >= 3) || base;

  return {
    remitente: primeraPalabra,
    palabrasClave:
      tipo === "seguro"
        ? "pago, recibo, marbete, carnet, poliza, cuota, comprobante"
        : "pago recibido, pago aplicado, recibo, comprobante, gracias por tu pago",
    usarMontoCorreo: tipo !== "seguro",
  };
}

export default function GmailPagosSyncModal({
  open,
  onClose,
  contratos = [],
  seguros = [],
  categoriasGasto = [],
  movimientos = [],
  tarjetas = [],
  diasCobro = [15, 30],
  itemChecklistObjetivo = null,
  onMarcarManual = null,
}) {
  const [conectado, setConectado] = useState(() => hasCachedGmailReadToken());
  const [diasAtras, setDiasAtras] = useState(30);
  const [escaneando, setEscaneando] = useState(false);
  const [yaEscaneo, setYaEscaneo] = useState(false);
  const [error, setError] = useState("");
  const [requiereReauth, setRequiereReauth] = useState(false);
  const [detecciones, setDetecciones] = useState([]);
  const [yaProcesadosCount, setYaProcesadosCount] = useState(0);
  const [seleccionados, setSeleccionados] = useState({});
  const [montosEditados, setMontosEditados] = useState({});
  const [importarCarnetMap, setImportarCarnetMap] = useState({});
  const [aplicando, setAplicando] = useState(false);
  const [resumenAplicado, setResumenAplicado] = useState(null);
  const [mostrarConfigRapida, setMostrarConfigRapida] = useState(false);
  const [remitentesDraft, setRemitentesDraft] = useState({});
  const [guardandoReglaKey, setGuardandoReglaKey] = useState("");

  const itemsConfigurables = useMemo(() => {
    const lista = [];
    for (const cat of categoriasGasto || []) {
      if (!cat?.id || !cat?.nombre) continue;
      const sugerencia = sugerirReglaParaItem(cat, "categoria");
      lista.push({
        key: `categoria:${cat.id}`,
        id: cat.id,
        tipo: "categoria",
        nombre: cat.nombre,
        subtitulo: cat.entidadName || cat.categoriaSuperior || "Categoría de gasto",
        activo: Boolean(cat.autoPagoCorreo?.activo && cat.autoPagoCorreo?.remitente),
        remitenteActual: cat.autoPagoCorreo?.remitente || "",
        sugerencia,
        raw: cat,
      });
    }
    for (const c of contratos || []) {
      if (c.estado === "Cancelado") continue;
      const sugerencia = sugerirReglaParaItem(c, "contrato");
      lista.push({
        key: `contrato:${c.id}`,
        id: c.id,
        tipo: "contrato",
        nombre: c.nombre || "Servicio",
        subtitulo: c.proveedor || c.categoria || "Servicio",
        activo: Boolean(c.autoPagoCorreo?.activo && c.autoPagoCorreo?.remitente),
        remitenteActual: c.autoPagoCorreo?.remitente || "",
        sugerencia,
        raw: c,
      });
    }
    for (const s of seguros || []) {
      if (s.estado === "Cancelado") continue;
      const sugerencia = sugerirReglaParaItem(s, "seguro");
      lista.push({
        key: `seguro:${s.id}`,
        id: s.id,
        tipo: "seguro",
        nombre: s.nombre || "Seguro",
        subtitulo: s.aseguradora || s.tipo || "Seguro",
        activo: Boolean(s.autoPagoCorreo?.activo && s.autoPagoCorreo?.remitente),
        remitenteActual: s.autoPagoCorreo?.remitente || "",
        sugerencia,
        raw: s,
      });
    }
    return lista;
  }, [categoriasGasto, contratos, seguros]);

  const reglasConfiguradas = useMemo(() => {
    const catCount = (categoriasGasto || []).filter(
      (cat) => cat?.id && cat.autoPagoCorreo?.activo && cat.autoPagoCorreo?.remitente
    ).length;
    const cCount = (contratos || []).filter(
      (c) => c.estado !== "Cancelado" && c.autoPagoCorreo?.activo && c.autoPagoCorreo?.remitente
    ).length;
    const sCount = (seguros || []).filter(
      (s) => s.estado !== "Cancelado" && s.autoPagoCorreo?.activo && s.autoPagoCorreo?.remitente
    ).length;
    return {
      categorias: catCount,
      contratos: cCount,
      seguros: sCount,
      total: catCount + cCount + sCount,
    };
  }, [categoriasGasto, contratos, seguros]);

  const handleToggleReglaRapida = async (entry, activar) => {
    const remitenteVal = String(
      remitentesDraft[entry.key] ?? (entry.remitenteActual || entry.sugerencia.remitente || "")
    ).trim();
    if (activar && !remitenteVal) {
      setError(`Escribe el nombre o dominio del remitente para "${entry.nombre}" (ej. coraasan, claro).`);
      return;
    }
    setGuardandoReglaKey(entry.key);
    setError("");
    try {
      const prevCfg = entry.raw?.autoPagoCorreo || {};
      const nextCfg = activar
        ? {
            ...prevCfg,
            activo: true,
            remitente: remitenteVal,
            palabrasClave: prevCfg.palabrasClave || entry.sugerencia.palabrasClave,
            usarMontoCorreo:
              typeof prevCfg.usarMontoCorreo === "boolean"
                ? prevCfg.usarMontoCorreo
                : entry.sugerencia.usarMontoCorreo,
            mensajesProcesados: Array.isArray(prevCfg.mensajesProcesados)
              ? prevCfg.mensajesProcesados
              : [],
          }
        : {
            ...prevCfg,
            activo: false,
          };

      if (entry.tipo === "categoria") {
        await updateCategoriaGasto(entry.id, { autoPagoCorreo: nextCfg });
      } else if (entry.tipo === "contrato") {
        await updateContrato(entry.id, { autoPagoCorreo: nextCfg });
      } else {
        await updateSeguro(entry.id, { autoPagoCorreo: nextCfg });
      }
      setMostrarConfigRapida(true);
    } catch (err) {
      setError(err?.message || "No se pudo guardar la regla de correo.");
    } finally {
      setGuardandoReglaKey("");
    }
  };

  const ejecutarEscaneo = useCallback(
    async (token, dias = diasAtras) => {
      if (!token) return;
      setMostrarConfigRapida(false);
      setEscaneando(true);
      setError("");
      setRequiereReauth(false);
      setResumenAplicado(null);
      try {
        const res = await buscarPagosProveedoresEnGmail({
          accessToken: token,
          contratos,
          seguros,
          categoriasGasto,
          tarjetas,
          movimientos,
          diasAtras: dias,
        });
        setDetecciones(res.detecciones || []);
        setYaProcesadosCount(res.yaProcesadosCount || 0);
        setYaEscaneo(true);

        const selInit = {};
        const montosInit = {};
        const carnetInit = {};
        for (const d of res.detecciones || []) {
          selInit[d.key] = !d.posibleDuplicado && d.montoFinal > 0;
          montosInit[d.key] = d.montoFinal > 0 ? String(d.montoFinal) : "";
          if (d.tipoOrigen === "seguro" && d.adjuntoImagen) {
            carnetInit[d.key] = true;
          }
        }
        setSeleccionados(selInit);
        setMontosEditados(montosInit);
        setImportarCarnetMap(carnetInit);
      } catch (err) {
        if (err?.status === 401 || err?.status === 403 || err?.code === "GMAIL_AUTH_EXPIRED") {
          clearCachedGmailAccessToken();
          setConectado(false);
          setRequiereReauth(true);
          setError("La sesión de lectura de Gmail expiró o requiere permiso. Vuelve a conectar con Google.");
        } else {
          setError(err?.message || "No se pudo consultar Gmail en este momento.");
        }
      } finally {
        setEscaneando(false);
      }
    },
    [contratos, seguros, categoriasGasto, tarjetas, movimientos, diasAtras]
  );

  useEffect(() => {
    if (!open) return;
    const tieneToken = hasCachedGmailReadToken();
    setConectado(tieneToken);
    setError("");
    setResumenAplicado(null);
    if (tieneToken && reglasConfiguradas.total > 0) {
      getOrRequestGmailReadAccessToken(false)
        .then((tk) => ejecutarEscaneo(tk, diasAtras))
        .catch(() => setConectado(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !aplicando) onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, aplicando, onClose]);

  const handleConectarGmail = async (forcePrompt = false) => {
    setError("");
    setRequiereReauth(false);
    try {
      const token = await getOrRequestGmailReadAccessToken(forcePrompt);
      setConectado(true);
      if (reglasConfiguradas.total > 0) {
        await ejecutarEscaneo(token, diasAtras);
      }
    } catch (err) {
      const code = err?.code || "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        setError("Cancelaste la ventana de acceso a Gmail. Puedes intentarlo cuando quieras.");
      } else if (code === "auth/popup-blocked") {
        setRequiereReauth(true);
        setError("El navegador bloqueó la ventana emergente de Google. Permite popups o usa acceso por redirección.");
      } else if (code === "auth/unauthorized-domain") {
        setError(err?.message || "El dominio actual no está autorizado para conectar con Google.");
      } else {
        setRequiereReauth(true);
        setError(err?.message || "No se pudo conectar con Gmail.");
      }
    }
  };

  const handleConectarPorRedireccion = async () => {
    setError("");
    try {
      await triggerGmailReadRedirectAuth("");
    } catch (err) {
      setError(err?.message || "No se pudo iniciar la conexión por redirección.");
    }
  };

  const handleReescanear = async (nuevosDias = diasAtras) => {
    setDiasAtras(nuevosDias);
    if (!hasCachedGmailReadToken()) {
      await handleConectarGmail(false);
      return;
    }
    try {
      const token = await getOrRequestGmailReadAccessToken(false);
      await ejecutarEscaneo(token, nuevosDias);
    } catch {
      setConectado(false);
    }
  };

  const handleDesconectar = () => {
    clearCachedGmailAccessToken();
    setConectado(false);
    setDetecciones([]);
    setYaEscaneo(false);
    setError("");
    setResumenAplicado(null);
  };

  const cantidadSeleccionados = useMemo(
    () => detecciones.filter((d) => seleccionados[d.key]).length,
    [detecciones, seleccionados]
  );

  const handleAplicarSeleccionados = async () => {
    const elegidas = detecciones.filter((d) => seleccionados[d.key]);
    if (elegidas.length === 0) return;

    setAplicando(true);
    setError("");
    setResumenAplicado(null);

    try {
      const token = await getOrRequestGmailReadAccessToken(false);
      const aplicadasKeys = new Set();
      let totalAplicados = 0;
      let carnetsActualizados = 0;
      const lealtadAcumulada = [];

      for (const d of elegidas) {
        const montoNum = Number(montosEditados[d.key] ?? d.montoFinal);
        if (!Number.isFinite(montoNum) || montoNum <= 0) {
          throw new Error(`Revisa el monto de "${d.nombre}" antes de aplicar.`);
        }
        const res = await aplicarPagoDetectadoDesdeGmail({
          deteccion: d,
          montoAplicar: montoNum,
          accessToken: token,
          tarjetas,
          diasCobro,
          importarCarnetImagen: Boolean(importarCarnetMap[d.key]),
        });
        aplicadasKeys.add(d.key);
        totalAplicados += 1;
        if (res.carnetActualizado) carnetsActualizados += 1;
        if (Array.isArray(res.lealtadGanada) && res.lealtadGanada.length > 0) {
          lealtadAcumulada.push(...res.lealtadGanada);
        }
      }

      setDetecciones((prev) => prev.filter((d) => !aplicadasKeys.has(d.key)));
      setSeleccionados((prev) => {
        const next = { ...prev };
        for (const k of aplicadasKeys) delete next[k];
        return next;
      });
      setResumenAplicado({
        totalAplicados,
        carnetsActualizados,
        lealtadAcumulada,
      });
    } catch (err) {
      if (err?.status === 401 || err?.status === 403 || err?.code === "GMAIL_AUTH_EXPIRED") {
        clearCachedGmailAccessToken();
        setConectado(false);
        setRequiereReauth(true);
      }
      setError(err?.message || "Ocurrió un error al registrar los pagos detectados.");
    } finally {
      setAplicando(false);
    }
  };

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-[2px]"
      onClick={() => {
        if (!aplicando) onClose?.();
      }}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--line)] bg-[var(--paper)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--sage-bg)] text-[var(--sage)] flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-serif text-lg sm:text-xl leading-tight text-[var(--ink)]">
                Detectar pagos desde Gmail
              </h3>
              <p className="text-xs text-[var(--ink-soft)] mt-0.5">
                Escanea confirmaciones de tus proveedores (CORAASAN, Claro, seguros y servicios) en solo lectura.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !aplicando && onClose?.()}
            className="p-1.5 rounded-lg !text-[var(--ink-soft)] hover:!text-[var(--ink)] hover:bg-[var(--card)] transition"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {itemChecklistObjetivo && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--blue-bg)] border border-[var(--blue)]/35 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Repeat className="w-4 h-4 text-[var(--blue)] shrink-0" />
                <span className="text-[var(--ink)] truncate">
                  Pago recurrente pendiente: <strong>{itemChecklistObjetivo.nombre}</strong>
                </span>
              </div>
              {typeof onMarcarManual === "function" && (
                <button
                  type="button"
                  disabled={aplicando}
                  onClick={() => {
                    const fn = onMarcarManual;
                    onClose?.();
                    fn();
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--card)] border border-[var(--line)] !text-[var(--ink)] hover:bg-[var(--paper)] transition cursor-pointer shrink-0"
                >
                  Marcar manualmente
                </button>
              )}
            </div>
          )}

          {/* Estado de reglas configuradas */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--paper)] border border-[var(--line)] text-xs">
            <div className="flex flex-wrap items-center gap-2 text-[var(--ink-soft)]">
              <span>
                Reglas activas:{" "}
                <strong className="text-[var(--ink)]">{reglasConfiguradas.total}</strong>
              </span>
              <span className="text-[var(--ink-soft)]">·</span>
              <span className="text-[var(--ink-soft)]">
                {reglasConfiguradas.categorias} categoría{reglasConfiguradas.categorias === 1 ? "" : "s"},{" "}
                {reglasConfiguradas.contratos} servicio{reglasConfiguradas.contratos === 1 ? "" : "s"} y{" "}
                {reglasConfiguradas.seguros} seguro{reglasConfiguradas.seguros === 1 ? "" : "s"}
              </span>
            </div>
            <div className="flex items-center gap-3">
              {itemsConfigurables.length > 0 && reglasConfiguradas.total > 0 && (
                <button
                  type="button"
                  onClick={() => setMostrarConfigRapida((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium !text-[var(--ink)] hover:opacity-80 transition cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {mostrarConfigRapida ? "Ocultar reglas" : "Configurar reglas"}
                </button>
              )}
              {conectado && (
                <button
                  type="button"
                  onClick={handleDesconectar}
                  className="inline-flex items-center gap-1 text-[11px] !text-[var(--ink-soft)] hover:!text-[var(--ink)] transition cursor-pointer"
                  title="Cerrar sesión de lectura de Gmail en esta pestaña"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Desconectar Gmail
                </button>
              )}
            </div>
          </div>

          {(reglasConfiguradas.total === 0 || mostrarConfigRapida) && (
            <div className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--paper)] text-xs text-[var(--ink)] space-y-2.5">
              {reglasConfiguradas.total === 0 ? (
                <div className="space-y-1">
                  <p className="font-semibold flex items-center gap-1.5 text-[var(--amber)]">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Activa la detección en al menos un servicio o seguro
                  </p>
                  <p className="text-[var(--ink-soft)] leading-relaxed">
                    {itemsConfigurables.length > 0
                      ? "Activa tus servicios o seguros aquí mismo indicando el remitente del proveedor (ej. coraasan, claro, pepin) y luego pulsa Buscar ahora."
                      : "Crea un servicio en Contratos y Servicios (por ejemplo CORAASAN o Claro) o una póliza en Seguros y activa la detección por correo."}
                  </p>
                </div>
              ) : (
                <p className="font-semibold text-[var(--ink)]">
                  Reglas rápidas de servicios y seguros
                </p>
              )}

              {itemsConfigurables.length > 0 && (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-0.5">
                  {itemsConfigurables.map((entry) => {
                    const valorRemitente =
                      remitentesDraft[entry.key] ??
                      (entry.remitenteActual || entry.sugerencia.remitente || "");
                    const guardando = guardandoReglaKey === entry.key;
                    return (
                      <div
                        key={entry.key}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--line)] bg-[var(--card)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            {entry.tipo === "seguro" ? (
                              <Shield className="w-3.5 h-3.5 text-[var(--ink-soft)] shrink-0" />
                            ) : entry.tipo === "categoria" ? (
                              <Tag className="w-3.5 h-3.5 text-[var(--ink-soft)] shrink-0" />
                            ) : (
                              <FileText className="w-3.5 h-3.5 text-[var(--ink-soft)] shrink-0" />
                            )}
                            <span className="font-semibold text-[var(--ink)] truncate">
                              {entry.nombre}
                            </span>
                            {entry.activo && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--sage-bg)] text-[var(--sage)] shrink-0">
                                Activa
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <span className="text-[11px] text-[var(--ink-soft)] shrink-0">
                              Remitente:
                            </span>
                            <input
                              type="text"
                              value={valorRemitente}
                              onChange={(e) =>
                                setRemitentesDraft((prev) => ({
                                  ...prev,
                                  [entry.key]: e.target.value,
                                }))
                              }
                              placeholder="ej. coraasan, claro"
                              className="w-full max-w-[200px] px-2 py-1 rounded-md border border-[var(--line)] bg-[var(--paper)] text-[11px] text-[var(--ink)]"
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {entry.activo ? (
                            <>
                              {remitentesDraft[entry.key] !== undefined &&
                                remitentesDraft[entry.key].trim() !== entry.remitenteActual && (
                                  <button
                                    type="button"
                                    disabled={guardando}
                                    onClick={() => handleToggleReglaRapida(entry, true)}
                                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--sage)] !text-white hover:opacity-95 disabled:opacity-50 transition cursor-pointer"
                                  >
                                    Guardar
                                  </button>
                                )}
                              <button
                                type="button"
                                disabled={guardando}
                                onClick={() => handleToggleReglaRapida(entry, false)}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-[var(--line)] bg-[var(--paper)] !text-[var(--ink-soft)] hover:!text-[var(--ink)] disabled:opacity-50 transition cursor-pointer"
                              >
                                {guardando ? "…" : "Desactivar"}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={guardando}
                              onClick={() => handleToggleReglaRapida(entry, true)}
                              className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--sage)] !text-white hover:opacity-95 disabled:opacity-50 transition cursor-pointer"
                            >
                              {guardando ? "Guardando…" : "Activar"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-xl border border-[var(--stamp)]/30 bg-[var(--stamp-bg)] text-xs text-[var(--stamp)] flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              {requiereReauth && (
                <button
                  type="button"
                  onClick={() => handleConectarGmail(true)}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--line)] !text-[var(--ink)] font-medium hover:bg-[var(--paper)] transition"
                >
                  Reconectar
                </button>
              )}
            </div>
          )}

          {resumenAplicado && (
            <div className="p-3.5 rounded-xl border border-[var(--sage)]/35 bg-[var(--sage-bg)] text-xs text-[var(--ink)] space-y-1.5">
              <p className="font-semibold text-[var(--sage)] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {resumenAplicado.totalAplicados === 1
                  ? "1 pago registrado y marcado en tu Checklist."
                  : `${resumenAplicado.totalAplicados} pagos registrados y marcados en tu Checklist.`}
              </p>
              {resumenAplicado.carnetsActualizados > 0 && (
                <p className="text-[var(--ink-soft)]">
                  Se actualizó la foto de carnet/marbete en tu Wallet de Seguros ({resumenAplicado.carnetsActualizados}).
                </p>
              )}
              {resumenAplicado.lealtadAcumulada.length > 0 && (
                <p className="flex items-center gap-1.5 text-[var(--sage)] font-medium">
                  <Award className="w-3.5 h-3.5 shrink-0" />
                  Recompensas acreditadas:{" "}
                  {resumenAplicado.lealtadAcumulada
                    .map(
                      (l) =>
                        `+${formatearSaldoLealtad(l.puntosGanados ?? l.ganado, l.programa?.unidad || l.unidad)} (${l.programa?.nombre || l.programaNombre || "Lealtad"})`
                    )
                    .join(", ")}
                </p>
              )}
            </div>
          )}

          {/* Bloque de conexión oficial Google cuando no hay token en memoria */}
          {!conectado ? (
            <div className="py-8 px-4 rounded-xl border border-[var(--line)] bg-[var(--paper)] text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[var(--card)] border border-[var(--line)] flex items-center justify-center mx-auto text-[var(--ink)]">
                <Mail className="w-6 h-6" />
              </div>
              <div className="max-w-md mx-auto space-y-1">
                <h4 className="font-semibold text-sm text-[var(--ink)]">
                  Conecta tu cuenta de Gmail para detectar recibos
                </h4>
                <p className="text-xs text-[var(--ink-soft)] leading-relaxed">
                  Solo leeremos los correos que coincidan con tus proveedores configurados y te mostraremos el resumen para que confirmes antes de registrar cualquier pago.
                </p>
              </div>
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleConectarGmail(false)}
                  className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-white !text-[#1f1f1f] border border-[#747775] hover:bg-[#f7f8f8] active:bg-[#eceeed] text-sm font-medium shadow-xs transition cursor-pointer"
                >
                  <GoogleLogoSvg />
                  <span>Conectar con Google (Gmail)</span>
                </button>
                {requiereReauth && (
                  <button
                    type="button"
                    onClick={handleConectarPorRedireccion}
                    className="text-xs !text-[var(--ink-soft)] underline underline-offset-2 hover:!text-[var(--ink)] transition cursor-pointer"
                  >
                    ¿Problemas con la ventana emergente? Conectar por redirección
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Barra de rango y escaneo */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-medium text-[var(--ink-soft)] mr-1">Buscar en los últimos:</span>
                  {OPCIONES_DIAS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={escaneando || aplicando}
                      onClick={() => handleReescanear(opt.value)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                        diasAtras === opt.value
                          ? "bg-[var(--sage)] !text-white border-[var(--sage)]"
                          : "bg-[var(--paper)] !text-[var(--ink-soft)] border-[var(--line)] hover:border-[var(--ink)]/40"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={escaneando || aplicando || reglasConfiguradas.total === 0}
                  onClick={() => handleReescanear(diasAtras)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--line)] bg-[var(--paper)] !text-[var(--ink)] hover:bg-[var(--card)] disabled:opacity-50 transition cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${escaneando ? "animate-spin" : ""}`} />
                  {escaneando ? "Buscando…" : "Buscar ahora"}
                </button>
              </div>

              {/* Estado cargando */}
              {escaneando && (
                <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-center">
                  <Loader2 className="w-6 h-6 text-[var(--sage)] animate-spin" />
                  <p className="text-sm font-medium text-[var(--ink)]">
                    Revisando correos de tus proveedores en Gmail…
                  </p>
                  <p className="text-xs text-[var(--ink-soft)]">
                    Buscando comprobantes en los últimos {diasAtras} días.
                  </p>
                </div>
              )}

              {/* Estado vacío */}
              {!escaneando && yaEscaneo && detecciones.length === 0 && (
                <div className="py-8 px-4 rounded-xl border border-[var(--line)] bg-[var(--paper)] text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-[var(--sage)] mx-auto" />
                  <p className="text-sm font-medium text-[var(--ink)]">
                    No hay pagos nuevos pendientes por registrar
                  </p>
                  <p className="text-xs text-[var(--ink-soft)] max-w-md mx-auto">
                    Se revisaron {reglasConfiguradas.total} regla{reglasConfiguradas.total === 1 ? "" : "s"} en los últimos {diasAtras} días.
                    {yaProcesadosCount > 0
                      ? ` (${yaProcesadosCount} correo${yaProcesadosCount === 1 ? "" : "s"} ya procesado${yaProcesadosCount === 1 ? "" : "s"} anteriormente).`
                      : " Si el pago llegó hace más tiempo, amplía el rango a 60 o 90 días."}
                  </p>
                </div>
              )}

              {/* Lista de detecciones */}
              {!escaneando && detecciones.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-[var(--ink-soft)]">
                    <span>
                      Encontramos <strong className="text-[var(--ink)]">{detecciones.length}</strong>{" "}
                      correo{detecciones.length === 1 ? "" : "s"} de confirmación
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const todosMarcados = detecciones.every((d) => seleccionados[d.key]);
                        const next = {};
                        for (const d of detecciones) {
                          next[d.key] = !todosMarcados;
                        }
                        setSeleccionados(next);
                      }}
                      className="!text-[var(--ink)] underline underline-offset-2 hover:opacity-80 cursor-pointer"
                    >
                      {detecciones.every((d) => seleccionados[d.key]) ? "Deseleccionar todos" : "Seleccionar todos"}
                    </button>
                  </div>

                  {detecciones.map((d) => {
                    const checked = Boolean(seleccionados[d.key]);
                    const esSeguro = d.tipoOrigen === "seguro";
                    return (
                      <div
                        key={d.key}
                        className={`p-3.5 rounded-xl border transition ${
                          checked
                            ? "border-[var(--sage)] bg-[var(--sage-bg)]/30"
                            : "border-[var(--line)] bg-[var(--paper)]"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              setSeleccionados((prev) => ({ ...prev, [d.key]: !prev[d.key] }))
                            }
                            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition cursor-pointer ${
                              checked
                                ? "bg-[var(--sage)] border-[var(--sage)] !text-white"
                                : "bg-[var(--card)] border-[var(--line)] !text-transparent hover:border-[var(--ink)]/50"
                            }`}
                            aria-label={`Seleccionar ${d.nombre}`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>

                          <div className="flex-1 min-w-0 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-[var(--card)] border border-[var(--line)] text-[var(--ink-soft)]">
                                  {esSeguro ? (
                                    <Shield className="w-3 h-3" />
                                  ) : d.tipoOrigen === "categoria" ? (
                                    <Tag className="w-3 h-3" />
                                  ) : (
                                    <FileText className="w-3 h-3" />
                                  )}
                                  {esSeguro
                                    ? d.cuotaSeguro
                                      ? `Seguro · Cuota ${d.cuotaSeguro.numero}`
                                      : "Seguro"
                                    : d.tipoOrigen === "categoria"
                                      ? "Categoría"
                                      : "Servicio"}
                                </span>
                                <span className="font-semibold text-sm text-[var(--ink)] truncate">
                                  {d.nombre}
                                </span>
                              </div>
                              <span className="text-[11px] font-mono text-[var(--ink-soft)] shrink-0">
                                {d.correo.date}
                              </span>
                            </div>

                            {/* Asunto y remitente */}
                            <div className="text-xs space-y-0.5">
                              <p className="font-medium text-[var(--ink)] leading-snug">
                                {d.correo.subject}
                              </p>
                              <p className="text-[11px] text-[var(--ink-soft)] truncate">
                                De: {d.correo.from}
                              </p>
                              {d.correo.snippet && (
                                <p className="text-[11px] text-[var(--ink-soft)] line-clamp-2 pt-0.5">
                                  “{d.correo.snippet}”
                                </p>
                              )}
                            </div>

                            {/* Monto editable y método de pago */}
                            <div className="flex flex-wrap items-center gap-3 pt-1">
                              <label className="flex items-center gap-1.5 text-xs">
                                <span className="text-[var(--ink-soft)]">Monto ({d.moneda === "USD" ? "US$" : "RD$"}):</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={montosEditados[d.key] ?? ""}
                                  onChange={(e) =>
                                    setMontosEditados((prev) => ({ ...prev, [d.key]: e.target.value }))
                                  }
                                  className="w-28 px-2 py-1 rounded-lg border border-[var(--line)] bg-[var(--card)] text-xs font-mono font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--sage)]"
                                />
                              </label>
                              {d.montoExtraido > 0 && (
                                <span className="text-[11px] text-[var(--sage)]">
                                  Leído del correo: {formatMoney(d.montoExtraido)}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-soft)] px-2 py-0.5 rounded-md bg-[var(--card)] border border-[var(--line)]">
                                <CreditCard className="w-3 h-3 text-[var(--ink-soft)]" />
                                {d.metodoPago === "Tarjeta de crédito" && d.tarjetaNombre
                                  ? `Tarjeta · ${d.tarjetaNombre}`
                                  : d.metodoPago || "Transferencia"}
                              </span>
                            </div>

                            {/* Advertencia de posible duplicado */}
                            {d.posibleDuplicado && (
                              <div className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/12 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>
                                  Posible duplicado con un gasto ya registrado: <strong>{d.duplicadoInfo}</strong>.
                                  Desmarcado por seguridad.
                                </span>
                              </div>
                            )}

                            {/* Adjunto de carnet/marbete para seguros */}
                            {esSeguro && (d.adjuntoImagen || d.adjuntoPdf) && (
                              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[var(--card)] border border-[var(--line)] text-[11px]">
                                <div className="flex items-center gap-1.5 text-[var(--ink-soft)] min-w-0">
                                  {d.adjuntoImagen ? (
                                    <ImageIcon className="w-3.5 h-3.5 text-[var(--sage)] shrink-0" />
                                  ) : (
                                    <Paperclip className="w-3.5 h-3.5 text-[var(--ink-soft)] shrink-0" />
                                  )}
                                  <span className="truncate">
                                    Adjunto detectado:{" "}
                                    <strong className="text-[var(--ink)]">
                                      {d.adjuntoImagen?.filename || d.adjuntoPdf?.filename}
                                    </strong>
                                  </span>
                                </div>
                                {d.adjuntoImagen && (
                                  <label className="inline-flex items-center gap-1.5 text-[var(--ink)] font-medium cursor-pointer shrink-0">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(importarCarnetMap[d.key])}
                                      onChange={(e) =>
                                        setImportarCarnetMap((prev) => ({
                                          ...prev,
                                          [d.key]: e.target.checked,
                                        }))
                                      }
                                      className="rounded accent-[var(--sage)]"
                                    />
                                    Guardar como carnet/marbete
                                  </label>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Pie */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-[var(--line)] bg-[var(--paper)]">
          <p className="text-[11px] text-[var(--ink-soft)]">
            Al aplicar se crea el movimiento, se tacha el Checklist y se acreditan millas si usas tarjeta.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={aplicando}
              onClick={() => onClose?.()}
              className="px-3.5 py-2 rounded-xl text-xs font-medium border border-[var(--line)] bg-[var(--card)] !text-[var(--ink)] hover:bg-[var(--paper)] transition cursor-pointer"
            >
              Cerrar
            </button>
            {conectado && detecciones.length > 0 && (
              <button
                type="button"
                disabled={aplicando || cantidadSeleccionados === 0}
                onClick={handleAplicarSeleccionados}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--sage)] !text-white hover:opacity-95 disabled:opacity-50 transition cursor-pointer"
              >
                {aplicando ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Registrando…
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Aplicar {cantidadSeleccionados > 0 ? `(${cantidadSeleccionados})` : ""}
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
