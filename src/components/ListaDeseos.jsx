import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Heart,
  Plus,
  ExternalLink,
  Trophy,
  Gift,
  Pencil,
  Trash2,
  Camera,
  Upload,
  Check,
  X,
  Package,
  Truck,
  Sparkles,
  AlertCircle,
  Search,
  RotateCcw,
  RefreshCw,
  FileSpreadsheet,
  Link2,
  Unlink,
} from "lucide-react";
import {
  getOrRequestSheetsAccessToken,
  getCachedSheetsAccessToken,
  clearCachedSheetsAccessToken,
} from "../firebase";
import {
  cargarConfigSheetDeseos,
  guardarConfigSheetDeseos,
  extraerGoogleSheetInfo,
  fetchDeseosFromGoogleSheet,
} from "../lib/googleSheetsDeseos";
import {
  addDeseo,
  updateDeseo,
  deleteDeseo,
  uploadDeseoImagen,
  importarDeseosBatch,
  canjearPuntos,
} from "../lib/db";
import {
  DESEOS_INICIALES,
  STORAGE_KEY_DESEOS_SEEDED,
  TARIFA_FIGIBOX_DEFAULT,
  calcularEnvioFigiBox,
  calcularTotalDeseoUSD,
  calcularCostoDOP,
  calcularDescuentoPct,
  parsearListaDeseosCSV,
  resolverImagenDeseo,
} from "../lib/listaDeseos";
import { calcularIngresoQuincenal } from "../lib/quincenaResumen";
import { periodoActualConfigurado } from "../lib/quincenaConfig";
import { GASTO_CATS_VARIABLE } from "../lib/categorias";
import { confirm } from "../lib/confirm";
import { reproducirSonidoCanje } from "../lib/sonidos";

const NOMBRES_MES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

function fmtUSD(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return `US$ ${v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDOP(n) {
  const v = Math.round(Number(n) || 0);
  return `RD$ ${v.toLocaleString("es")}`;
}

function emptyForm() {
  return {
    producto: "",
    enlace: "",
    precioOfertaUSD: "",
    precioListaUSD: "",
    pesoLb: "",
    tarifaFigiBox: String(TARIFA_FIGIBOX_DEFAULT),
    envioEstimadoUSD: "",
    imagenUrl: "",
    notas: "",
  };
}

export default function ListaDeseos({
  deseos = [],
  deseosLoaded = true,
  puntos = 0,
  categoriasGasto = [],
  categoriasPuntos = [],
  fuentesIngreso = [],
  topesAjuste = {},
  diasCobro = null,
  tipoCambio = null,
}) {
  const tasaStorageKey = "smart-finance-deseos-tasa-usd";
  const [tasaManual, setTasaManual] = useState(() => {
    try {
      const s = localStorage.getItem(tasaStorageKey);
      return s && Number(s) > 0 ? Number(s) : null;
    } catch {
      return null;
    }
  });
  const tasaUSD = useMemo(() => {
    if (tasaManual && tasaManual > 0) return tasaManual;
    if (tipoCambio && Number(tipoCambio) > 0) return Number(tipoCambio);
    return 60;
  }, [tasaManual, tipoCambio]);

  const [filtroEstado, setFiltroEstado] = useState("todos");
  const [busqueda, setBusqueda] = useState("");
  const [mensaje, setMensaje] = useState(null);
  const [errorGlobal, setErrorGlobal] = useState(null);

  // Modal Agregar / Editar
  const [showFormModal, setShowFormModal] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [fotoFile, setFotoFile] = useState(null);
  const [fotoPreview, setFotoPreview] = useState(null);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState(null);

  // Subida rápida de foto desde tarjeta
  const [subiendoFotoId, setSubiendoFotoId] = useState(null);
  const quickPhotoInputRef = useRef(null);
  const quickPhotoTargetRef = useRef(null);

  // Modal Importar CSV
  const [showImportModal, setShowImportModal] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [importingCsv, setImportingCsv] = useState(false);
  const [importError, setImportError] = useState(null);
  const [brokenImages, setBrokenImages] = useState({});

  // Sincronización automática con Google Sheets
  const [sheetConfig, setSheetConfig] = useState(() => cargarConfigSheetDeseos());
  const [showSheetModal, setShowSheetModal] = useState(false);
  const [sheetUrlInput, setSheetUrlInput] = useState(() => cargarConfigSheetDeseos()?.url || "");
  const [sheetSyncing, setSheetSyncing] = useState(false);
  const [sheetError, setSheetError] = useState(null);
  const [sheetNeedsAuth, setSheetNeedsAuth] = useState(() => !getCachedSheetsAccessToken());
  const deseosRef = useRef(deseos);
  useEffect(() => {
    deseosRef.current = deseos;
  }, [deseos]);
  const syncingRef = useRef(false);

  // Modal Canjear por puntos y enviar al presupuesto
  const [canjeItem, setCanjeItem] = useState(null);
  const periodoDefault = useMemo(() => periodoActualConfigurado(diasCobro), [diasCobro]);
  const [canjeCategoria, setCanjeCategoria] = useState("");
  const [canjeYear, setCanjeYear] = useState(periodoDefault.year);
  const [canjeMonth, setCanjeMonth] = useState(periodoDefault.month);
  const [canjeQuincena, setCanjeQuincena] = useState(periodoDefault.quincena);
  const [canjeNota, setCanjeNota] = useState("");
  const [canjeSaving, setCanjeSaving] = useState(false);
  const [canjeError, setCanjeError] = useState(null);

  // Carga automática inicial de los 4 productos del archivo adjuntado (solo una vez)
  const seedAttemptedRef = useRef(false);
  useEffect(() => {
    if (!deseosLoaded || seedAttemptedRef.current) return;
    if (deseos.length > 0) {
      try {
        localStorage.setItem(STORAGE_KEY_DESEOS_SEEDED, "1");
      } catch {}
      return;
    }
    let alreadySeeded = false;
    try {
      alreadySeeded = localStorage.getItem(STORAGE_KEY_DESEOS_SEEDED) === "1";
    } catch {}
    if (alreadySeeded) return;
    seedAttemptedRef.current = true;
    try {
      localStorage.setItem(STORAGE_KEY_DESEOS_SEEDED, "1");
    } catch {}
    importarDeseosBatch(DESEOS_INICIALES).catch((err) => {
      console.warn("No se pudo sembrar la lista de deseos inicial:", err);
      seedAttemptedRef.current = false;
    });
  }, [deseosLoaded, deseos.length]);

  // Limpiar URL temporal de vista previa de foto
  useEffect(() => {
    return () => {
      if (fotoPreview && fotoPreview.startsWith("blob:")) {
        URL.revokeObjectURL(fotoPreview);
      }
    };
  }, [fotoPreview]);

  const categoriasCanjeables = useMemo(() => {
    const generadoras = new Set(categoriasPuntos || []);
    const base =
      Array.isArray(categoriasGasto) && categoriasGasto.length > 0
        ? categoriasGasto.map((c) => (typeof c === "string" ? c : c?.nombre)).filter(Boolean)
        : GASTO_CATS_VARIABLE;
    const unicas = Array.from(new Set(base));
    return unicas.filter((nombre) => !generadoras.has(nombre));
  }, [categoriasGasto, categoriasPuntos]);

  useEffect(() => {
    if (!canjeCategoria && categoriasCanjeables.length > 0) {
      const preferida = categoriasCanjeables.find((c) => /deseo|capricho|personal|tecnolog|compra|entretenimiento|ocio|otro/i.test(c));
      setCanjeCategoria(preferida || categoriasCanjeables[0]);
    }
  }, [canjeCategoria, categoriasCanjeables]);

  const itemsConCalculos = useMemo(() => {
    return (deseos || []).map((item) => {
      const totalUSD = calcularTotalDeseoUSD(item);
      const totalDOP = calcularCostoDOP(totalUSD, tasaUSD);
      const descuentoPct = calcularDescuentoPct(item);
      const puntosDisp = Math.max(Math.round(Number(puntos) || 0), 0);
      const progresoPct = totalDOP > 0 ? Math.min(100, Math.round((puntosDisp / totalDOP) * 100)) : 100;
      const alcanzaPuntos = puntosDisp >= totalDOP;
      const faltanPuntos = Math.max(totalDOP - puntosDisp, 0);
      return {
        ...item,
        totalUSD,
        totalDOP,
        descuentoPct,
        progresoPct,
        alcanzaPuntos,
        faltanPuntos,
        imgSrc: resolverImagenDeseo(item),
      };
    });
  }, [deseos, tasaUSD, puntos]);

  const resumen = useMemo(() => {
    const pendientes = itemsConCalculos.filter((i) => i.estado !== "canjeado" && i.estado !== "comprado");
    const canjeados = itemsConCalculos.filter((i) => i.estado === "canjeado" || i.estado === "comprado");
    const alcanzan = pendientes.filter((i) => i.alcanzaPuntos);
    const totalPendienteUSD = pendientes.reduce((s, i) => s + i.totalUSD, 0);
    const totalPendienteDOP = pendientes.reduce((s, i) => s + i.totalDOP, 0);
    return {
      total: itemsConCalculos.length,
      pendientes: pendientes.length,
      canjeados: canjeados.length,
      alcanzan: alcanzan.length,
      totalPendienteUSD,
      totalPendienteDOP,
    };
  }, [itemsConCalculos]);

  const itemsFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return itemsConCalculos.filter((item) => {
      if (filtroEstado === "deseados" && (item.estado === "canjeado" || item.estado === "comprado")) return false;
      if (filtroEstado === "alcanzan" && (item.estado === "canjeado" || item.estado === "comprado" || !item.alcanzaPuntos)) return false;
      if (filtroEstado === "canjeados" && item.estado !== "canjeado" && item.estado !== "comprado") return false;
      if (q) {
        const hay = `${item.producto || ""} ${item.notas || ""} ${item.enlace || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [itemsConCalculos, filtroEstado, busqueda]);

  const mostrarAviso = (txt) => {
    setMensaje(txt);
    setErrorGlobal(null);
    setTimeout(() => setMensaje((prev) => (prev === txt ? null : prev)), 5000);
  };

  const abrirNuevo = () => {
    setEditItem(null);
    setForm(emptyForm());
    setFotoFile(null);
    setFotoPreview(null);
    setFormError(null);
    setShowFormModal(true);
  };

  const abrirEditar = (item) => {
    setEditItem(item);
    setForm({
      producto: item.producto || "",
      enlace: item.enlace || "",
      precioOfertaUSD: item.precioOfertaUSD != null ? String(item.precioOfertaUSD) : "",
      precioListaUSD: item.precioListaUSD != null ? String(item.precioListaUSD) : "",
      pesoLb: item.pesoLb != null ? String(item.pesoLb) : "",
      tarifaFigiBox: String(item.tarifaFigiBox || TARIFA_FIGIBOX_DEFAULT),
      envioEstimadoUSD: item.envioEstimadoUSD != null ? String(item.envioEstimadoUSD) : "",
      imagenUrl: item.imagenUrl || "",
      notas: item.notas || "",
    });
    setFotoFile(null);
    setFotoPreview(item.imgSrc || null);
    setFormError(null);
    setShowFormModal(true);
  };

  const actualizarPesoOTarifa = (campo, valor) => {
    setForm((prev) => {
      const next = { ...prev, [campo]: valor };
      const p = Number(next.pesoLb);
      const t = Number(next.tarifaFigiBox) || TARIFA_FIGIBOX_DEFAULT;
      if (Number.isFinite(p) && p > 0) {
        next.envioEstimadoUSD = String(calcularEnvioFigiBox(p, t));
      }
      return next;
    });
  };

  const handleSeleccionFotoModal = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fotoPreview && fotoPreview.startsWith("blob:")) URL.revokeObjectURL(fotoPreview);
    setFotoFile(file);
    setFotoPreview(URL.createObjectURL(file));
    e.target.value = "";
  };

  const handleGuardarForm = async (e) => {
    e.preventDefault();
    if (!form.producto.trim()) {
      setFormError("Escribe el nombre del producto.");
      return;
    }
    const precioOferta = Number(form.precioOfertaUSD) || 0;
    if (precioOferta <= 0) {
      setFormError("Ingresa un precio en USD mayor a cero.");
      return;
    }
    const peso = Number(form.pesoLb) || 0;
    const tarifa = Number(form.tarifaFigiBox) > 0 ? Number(form.tarifaFigiBox) : TARIFA_FIGIBOX_DEFAULT;
    const envio =
      form.envioEstimadoUSD !== "" && Number.isFinite(Number(form.envioEstimadoUSD))
        ? Number(form.envioEstimadoUSD)
        : calcularEnvioFigiBox(peso, tarifa);
    const totalUSD = Number((precioOferta + envio).toFixed(2));
    const lista =
      form.precioListaUSD !== "" && Number.isFinite(Number(form.precioListaUSD))
        ? Number(form.precioListaUSD)
        : null;

    setSavingForm(true);
    setFormError(null);
    try {
      const payload = {
        producto: form.producto.trim(),
        enlace: form.enlace.trim(),
        precioOfertaUSD: precioOferta,
        precioListaUSD: lista,
        pesoLb: peso,
        tarifaFigiBox: tarifa,
        envioEstimadoUSD: envio,
        costoTotalUSD: totalUSD,
        imagenUrl: form.imagenUrl.trim(),
        notas: form.notas.trim(),
      };
      let targetId = editItem?.id;
      if (targetId) {
        await updateDeseo(targetId, payload);
      } else {
        targetId = await addDeseo({ ...payload, estado: "deseado" });
      }
      if (fotoFile && targetId) {
        await uploadDeseoImagen(targetId, fotoFile);
      }
      setShowFormModal(false);
      mostrarAviso(editItem ? "Producto actualizado." : "Producto agregado a tu lista de deseos.");
    } catch (err) {
      setFormError(err.message || String(err));
    } finally {
      setSavingForm(false);
    }
  };

  const dispararSubidaFotoRapida = (item) => {
    quickPhotoTargetRef.current = item;
    if (quickPhotoInputRef.current) quickPhotoInputRef.current.click();
  };

  const handleSubidaFotoRapida = async (e) => {
    const file = e.target.files?.[0];
    const target = quickPhotoTargetRef.current;
    e.target.value = "";
    if (!file || !target?.id) return;
    setSubiendoFotoId(target.id);
    setErrorGlobal(null);
    try {
      await uploadDeseoImagen(target.id, file);
      mostrarAviso("Foto actualizada.");
    } catch (err) {
      setErrorGlobal("No se pudo subir la foto: " + (err.message || String(err)));
    } finally {
      setSubiendoFotoId(null);
      quickPhotoTargetRef.current = null;
    }
  };

  const handleEliminar = async (item) => {
    if (!(await confirm(`¿Eliminar "${item.producto}" de tu lista de deseos?`))) return;
    try {
      await deleteDeseo(item.id);
      mostrarAviso("Producto eliminado.");
    } catch (err) {
      setErrorGlobal(err.message || String(err));
    }
  };

  const handleRevertirEstado = async (item) => {
    try {
      await updateDeseo(item.id, { estado: "deseado" });
      mostrarAviso("Producto devuelto a la lista de deseos.");
    } catch (err) {
      setErrorGlobal(err.message || String(err));
    }
  };

  const abrirModalCanje = (item) => {
    setCanjeItem(item);
    setCanjeYear(periodoDefault.year);
    setCanjeMonth(periodoDefault.month);
    setCanjeQuincena(periodoDefault.quincena);
    setCanjeNota(`Lista de deseos: ${item.producto.slice(0, 80)}`);
    setCanjeError(null);
  };

  const ingresoQuincenalFijo = useMemo(() => {
    return calcularIngresoQuincenal(fuentesIngreso || [], canjeQuincena);
  }, [fuentesIngreso, canjeQuincena]);

  const handleConfirmarCanje = async (e) => {
    e.preventDefault();
    if (!canjeItem) return;
    if (!canjeCategoria) {
      setCanjeError("Selecciona una categoría de presupuesto.");
      return;
    }
    const puntosRequeridos = Math.max(Math.round(canjeItem.totalDOP), 1);
    const puntosDisp = Math.max(Math.round(Number(puntos) || 0), 0);
    if (puntosRequeridos > puntosDisp) {
      setCanjeError(
        `No tienes suficientes puntos. Necesitas ${puntosRequeridos.toLocaleString("es")} pts y tienes ${puntosDisp.toLocaleString("es")} pts (te faltan ${(puntosRequeridos - puntosDisp).toLocaleString("es")} pts).`
      );
      return;
    }

    setCanjeSaving(true);
    setCanjeError(null);
    try {
      const topeCategoria = topesAjuste?.[canjeCategoria] != null ? Number(topesAjuste[canjeCategoria]) : null;
      await canjearPuntos({
        montoACanjear: puntosRequeridos,
        year: Number(canjeYear),
        month: Number(canjeMonth),
        quincena: canjeQuincena,
        categoria: canjeCategoria,
        topeCategoria: Number.isFinite(topeCategoria) && topeCategoria > 0 ? topeCategoria : null,
        ingresoQuincenalFijo: ingresoQuincenalFijo > 0 ? ingresoQuincenalFijo : null,
        nota: canjeNota.trim() || `Lista de deseos: ${canjeItem.producto.slice(0, 60)}`,
      });
      await updateDeseo(canjeItem.id, {
        estado: "canjeado",
        canjeadoFecha: new Date().toISOString().slice(0, 10),
        canjeadoPuntos: puntosRequeridos,
        canjeadoMontoDOP: puntosRequeridos,
        canjeadoCategoria: canjeCategoria,
        canjeadoPeriodo: `${canjeYear}-${String(canjeMonth).padStart(2, "0")}-${canjeQuincena}`,
      });
      reproducirSonidoCanje();
      const prodNombre = canjeItem.producto.slice(0, 40);
      setCanjeItem(null);
      mostrarAviso(
        `¡Canjeado! Se usaron ${puntosRequeridos.toLocaleString("es")} pts para agregar "${prodNombre}" a "${canjeCategoria}" (${NOMBRES_MES[canjeMonth - 1]} ${canjeQuincena}).`
      );
    } catch (err) {
      setCanjeError(err.message || String(err));
    } finally {
      setCanjeSaving(false);
    }
  };

  const aplicarItemsSincronizados = async (parsed, { soloSiCambio = false } = {}) => {
    const listaActual = deseosRef.current || [];
    let actualizados = 0;
    const nuevos = [];
    for (const item of parsed) {
      const nombreNorm = (item.producto || "").trim().toLowerCase();
      const idNorm = item.idOriginal != null ? String(item.idOriginal).trim() : "";
      const existente = listaActual.find(
        (d) =>
          (idNorm && String(d.idOriginal || "").trim() === idNorm) ||
          (nombreNorm && (d.producto || "").trim().toLowerCase() === nombreNorm)
      );
      if (existente) {
        const patch = {
          producto: item.producto,
          precioOfertaUSD: item.precioOfertaUSD,
          precioListaUSD: item.precioListaUSD,
          enlace: item.enlace || existente.enlace || "",
          pesoLb: item.pesoLb,
          tarifaFigiBox: item.tarifaFigiBox,
          envioEstimadoUSD: item.envioEstimadoUSD,
          costoTotalUSD: item.costoTotalUSD,
        };
        if (item.imagenUrl) patch.imagenUrl = item.imagenUrl;

        const cambio =
          !soloSiCambio ||
          (existente.producto || "") !== patch.producto ||
          Number(existente.precioOfertaUSD ?? 0) !== Number(patch.precioOfertaUSD ?? 0) ||
          (existente.precioListaUSD ?? null) !== (patch.precioListaUSD ?? null) ||
          (existente.enlace || "") !== patch.enlace ||
          Number(existente.pesoLb ?? 0) !== Number(patch.pesoLb ?? 0) ||
          Number(existente.tarifaFigiBox ?? TARIFA_FIGIBOX_DEFAULT) !== Number(patch.tarifaFigiBox ?? TARIFA_FIGIBOX_DEFAULT) ||
          Number(existente.envioEstimadoUSD ?? 0) !== Number(patch.envioEstimadoUSD ?? 0) ||
          Number(existente.costoTotalUSD ?? 0) !== Number(patch.costoTotalUSD ?? 0) ||
          (patch.imagenUrl && (existente.imagenUrl || "") !== patch.imagenUrl);

        if (cambio) {
          await updateDeseo(existente.id, patch);
          actualizados++;
        }
      } else {
        nuevos.push(item);
      }
    }
    if (nuevos.length > 0) {
      await importarDeseosBatch(nuevos);
    }
    if (actualizados > 0 || nuevos.length > 0) {
      setBrokenImages({});
    }
    return { actualizados, nuevos: nuevos.length };
  };

  const sincronizarGoogleSheet = async (configObjetivo, { interactivo = false, silencioso = false } = {}) => {
    const cfg = configObjetivo || sheetConfig;
    if (!cfg?.spreadsheetId || syncingRef.current) return;

    let accessToken = getCachedSheetsAccessToken();
    if (!accessToken) {
      if (!interactivo) {
        setSheetNeedsAuth(true);
        return;
      }
      try {
        accessToken = await getOrRequestSheetsAccessToken(false);
        setSheetNeedsAuth(false);
      } catch (authErr) {
        const code = authErr?.code || "";
        if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
          setSheetError("No se pudo autorizar el acceso a Google Sheets. Intenta nuevamente.");
        }
        return;
      }
    }

    syncingRef.current = true;
    setSheetSyncing(true);
    if (!silencioso) setSheetError(null);

    try {
      const { titulo, hoja, items } = await fetchDeseosFromGoogleSheet({
        spreadsheetId: cfg.spreadsheetId,
        gid: cfg.gid,
        accessToken,
      });

      if (items.length === 0) {
        if (!silencioso) {
          setSheetError("La hoja se leyó correctamente, pero no se encontraron productos válidos.");
        }
        return;
      }

      const { actualizados, nuevos } = await aplicarItemsSincronizados(items, { soloSiCambio: true });
      const nuevaConfig = {
        ...cfg,
        titulo,
        hoja,
        lastSyncAt: new Date().toISOString(),
        totalFilas: items.length,
      };
      guardarConfigSheetDeseos(nuevaConfig);
      setSheetConfig(nuevaConfig);
      setSheetNeedsAuth(false);
      setSheetError(null);

      if (!silencioso) {
        const partes = [];
        if (nuevos > 0) partes.push(`${nuevos} nuevo(s)`);
        if (actualizados > 0) partes.push(`${actualizados} actualizado(s)`);
        mostrarAviso(
          partes.length > 0
            ? `Google Sheets sincronizado: ${partes.join(" y ")}.`
            : `Google Sheets al día (${items.length} productos verificados).`
        );
      } else if (nuevos > 0 || actualizados > 0) {
        const partes = [];
        if (nuevos > 0) partes.push(`${nuevos} nuevo(s)`);
        if (actualizados > 0) partes.push(`${actualizados} actualizado(s)`);
        mostrarAviso(`Lista actualizada desde Google Sheets: ${partes.join(" y ")}.`);
      }
    } catch (err) {
      if (err?.code === "SHEETS_AUTH_EXPIRED" || err?.code === "SHEETS_AUTH_REQUIRED") {
        clearCachedSheetsAccessToken();
        setSheetNeedsAuth(true);
        if (!silencioso) setSheetError("Tu sesión de Google Sheets venció. Pulsa «Sincronizar» para reconectar.");
      } else if (!silencioso) {
        setSheetError(err?.message || "No se pudo sincronizar con Google Sheets.");
      }
    } finally {
      syncingRef.current = false;
      setSheetSyncing(false);
    }
  };

  // Auto-sincronización al abrir la vista, al volver a la pestaña y cada 2 minutos mientras haya permiso activo
  useEffect(() => {
    if (!sheetConfig?.spreadsheetId || !deseosLoaded) return;
    if (getCachedSheetsAccessToken()) {
      sincronizarGoogleSheet(sheetConfig, { interactivo: false, silencioso: true });
    }
    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible" && getCachedSheetsAccessToken()) {
        sincronizarGoogleSheet(sheetConfig, { interactivo: false, silencioso: true });
      }
    }, 120000);
    const onVisibility = () => {
      if (document.visibilityState === "visible" && getCachedSheetsAccessToken()) {
        sincronizarGoogleSheet(sheetConfig, { interactivo: false, silencioso: true });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [sheetConfig?.spreadsheetId, sheetConfig?.gid, deseosLoaded]);

  const handleConectarGoogleSheet = async (e) => {
    e.preventDefault();
    setSheetError(null);
    const info = extraerGoogleSheetInfo(sheetUrlInput);
    if (!info) {
      setSheetError("Pega un enlace válido de Google Sheets (https://docs.google.com/spreadsheets/d/…).");
      return;
    }
    // Solicitar permiso de inmediato dentro del evento del usuario para evitar bloqueo de popup
    let accessToken = getCachedSheetsAccessToken();
    if (!accessToken) {
      try {
        accessToken = await getOrRequestSheetsAccessToken(false);
        setSheetNeedsAuth(false);
      } catch (authErr) {
        const code = authErr?.code || "";
        if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
          setSheetError("No se pudo autorizar el acceso a Google Sheets.");
        }
        return;
      }
    }
    const nuevaConfig = {
      url: info.url,
      spreadsheetId: info.spreadsheetId,
      gid: info.gid,
      titulo: sheetConfig?.spreadsheetId === info.spreadsheetId ? sheetConfig.titulo : "",
      hoja: sheetConfig?.spreadsheetId === info.spreadsheetId ? sheetConfig.hoja : "",
      lastSyncAt: null,
    };
    guardarConfigSheetDeseos(nuevaConfig);
    setSheetConfig(nuevaConfig);
    setShowSheetModal(false);
    await sincronizarGoogleSheet(nuevaConfig, { interactivo: false, silencioso: false });
  };

  const handleDesconectarSheet = async () => {
    const ok = await confirm(
      "¿Desconectar esta hoja de Google Sheets? Tus productos actuales se conservarán en la lista.",
      { confirmText: "Desconectar" }
    );
    if (!ok) return;
    guardarConfigSheetDeseos(null);
    setSheetConfig(null);
    setSheetUrlInput("");
    setSheetError(null);
    mostrarAviso("Hoja de Google Sheets desconectada.");
  };

  const handleImportarTextoCSV = async (texto) => {
    setImportError(null);
    const parsed = parsearListaDeseosCSV(texto);
    if (parsed.length === 0) {
      setImportError("No se encontraron productos válidos. Asegúrate de incluir los encabezados.");
      return;
    }
    setImportingCsv(true);
    try {
      const { actualizados, nuevos } = await aplicarItemsSincronizados(parsed, { soloSiCambio: false });
      setCsvText("");
      setShowImportModal(false);
      const partes = [];
      if (actualizados > 0) partes.push(`${actualizados} actualizado(s)`);
      if (nuevos > 0) partes.push(`${nuevos} agregado(s)`);
      mostrarAviso(`Lista sincronizada: ${partes.join(" y ")}.`);
    } catch (err) {
      setImportError(err.message || String(err));
    } finally {
      setImportingCsv(false);
    }
  };

  const handleArchivoCSV = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => handleImportarTextoCSV(String(reader.result || ""));
    reader.onerror = () => setImportError("No se pudo leer el archivo.");
    reader.readAsText(file, "utf-8");
  };

  const handleRestaurarIniciales = async () => {
    setImportError(null);
    setImportingCsv(true);
    try {
      const existentes = new Set((deseos || []).map((d) => (d.producto || "").trim().toLowerCase()));
      const faltantes = DESEOS_INICIALES.filter((d) => !existentes.has(d.producto.trim().toLowerCase()));
      if (faltantes.length === 0) {
        setImportError("Los 4 productos del archivo original ya están en tu lista.");
        return;
      }
      await importarDeseosBatch(faltantes);
      setShowImportModal(false);
      mostrarAviso(`Se agregaron ${faltantes.length} producto(s) del archivo original.`);
    } catch (err) {
      setImportError(err.message || String(err));
    } finally {
      setImportingCsv(false);
    }
  };

  const handleCambiarTasa = (val) => {
    const num = Number(val);
    if (!val) {
      setTasaManual(null);
      try {
        localStorage.removeItem(tasaStorageKey);
      } catch {}
      return;
    }
    if (Number.isFinite(num) && num > 0) {
      setTasaManual(num);
      try {
        localStorage.setItem(tasaStorageKey, String(num));
      } catch {}
    }
  };

  const puntosDispInt = Math.max(Math.round(Number(puntos) || 0), 0);

  return (
    <div style={{ maxWidth: 1120, margin: "0 auto", paddingBottom: 32 }}>
      <input
        ref={quickPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleSubidaFotoRapida}
        style={{ display: "none" }}
      />

      {/* Encabezado y resumen de puntos */}
      <div
        style={{
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: 12,
          padding: 16,
          marginBottom: 16,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2 className="despensa-tab-font" style={{ margin: 0, fontSize: 19, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
              <Heart size={19} style={{ color: "var(--stamp)" }} /> Lista de deseos
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--ink-soft)" }}>
              Productos de Amazon con envío estimado FigiBox. Para pasarlos al presupuesto debes canjear tus puntos generados (<strong>1 pt = RD$ 1</strong>).
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => {
                setSheetUrlInput(sheetConfig?.url || "");
                setSheetError(null);
                setShowSheetModal(true);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 12px",
                fontSize: 12.5,
                fontWeight: 500,
                borderRadius: 8,
                border: sheetConfig ? "1px solid var(--sage)" : "1px solid var(--line)",
                background: sheetConfig ? "var(--sage-bg)" : "var(--paper)",
                color: sheetConfig ? "var(--sage)" : "var(--ink)",
                cursor: "pointer",
              }}
            >
              <FileSpreadsheet size={14} /> {sheetConfig ? "Google Sheets" : "Conectar Sheets"}
            </button>
            <button
              type="button"
              onClick={() => {
                setImportError(null);
                setShowImportModal(true);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 12px",
                fontSize: 12.5,
                fontWeight: 500,
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                color: "var(--ink)",
                cursor: "pointer",
              }}
            >
              <Upload size={14} /> Importar CSV
            </button>
            <button
              type="button"
              onClick={abrirNuevo}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                fontSize: 12.5,
                fontWeight: 600,
                borderRadius: 8,
                border: "none",
                background: "var(--sage)",
                color: "#fff",
                cursor: "pointer",
              }}
            >
              <Plus size={15} /> Agregar producto
            </button>
          </div>
        </div>

        {/* KPIs compactos */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: 10,
          }}
        >
          <div style={{ background: "var(--sage-bg)", border: "1px solid var(--sage)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--sage)", display: "flex", alignItems: "center", gap: 5 }}>
              <Trophy size={13} /> Puntos disponibles
            </div>
            <div className="despensa-mono" style={{ fontSize: 20, fontWeight: 700, color: "var(--sage)", marginTop: 2 }}>
              {puntosDispInt.toLocaleString("es")} pts
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>≈ {fmtDOP(puntosDispInt)} liberables</div>
          </div>

          <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Pendientes en lista</div>
            <div className="despensa-mono" style={{ fontSize: 20, fontWeight: 700, color: "var(--ink)", marginTop: 2 }}>
              {resumen.pendientes}
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>{resumen.canjeados} canjeado(s)</div>
          </div>

          <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Total pendiente estimado</div>
            <div className="despensa-mono" style={{ fontSize: 17, fontWeight: 700, color: "var(--ink)", marginTop: 3 }}>
              {fmtUSD(resumen.totalPendienteUSD)}
            </div>
            <div className="despensa-mono" style={{ fontSize: 11, color: "var(--ink-soft)" }}>
              ≈ {fmtDOP(resumen.totalPendienteDOP)}
            </div>
          </div>

          <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <span>Tasa USD → RD$</span>
              {tasaManual && (
                <button
                  type="button"
                  onClick={() => handleCambiarTasa("")}
                  title="Usar tasa automática"
                  style={{ background: "none", border: "none", color: "var(--blue)", cursor: "pointer", fontSize: 10.5, padding: 0 }}
                >
                  Auto
                </button>
              )}
            </div>
            <input
              type="number"
              step="0.1"
              min="1"
              value={tasaManual ?? tasaUSD}
              onChange={(e) => handleCambiarTasa(e.target.value)}
              className="despensa-mono"
              style={{
                width: "100%",
                marginTop: 3,
                padding: "4px 8px",
                fontSize: 15,
                fontWeight: 700,
                background: "var(--card)",
                color: "var(--ink)",
                border: "1px solid var(--line)",
                borderRadius: 7,
              }}
            />
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 2 }}>
              {resumen.alcanzan > 0 ? `${resumen.alcanzan} listo(s) para canjear` : "Acumula puntos para canjear"}
            </div>
          </div>
        </div>

        {/* Barra compacta de sincronización con Google Sheets */}
        {sheetConfig && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 10,
              padding: "9px 12px",
              borderRadius: 10,
              background: "var(--paper)",
              border: "1px solid var(--line)",
              fontSize: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 }}>
              <FileSpreadsheet size={15} style={{ color: "var(--sage)", flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <span style={{ fontWeight: 600, color: "var(--ink)" }}>
                  {sheetConfig.titulo || "Google Sheets conectado"}
                </span>
                {sheetConfig.hoja && (
                  <span style={{ color: "var(--ink-soft)" }}> · {sheetConfig.hoja}</span>
                )}
                <span style={{ color: "var(--ink-soft)" }}>
                  {sheetSyncing
                    ? " · Sincronizando…"
                    : sheetNeedsAuth
                      ? " · Pulsa Sincronizar para actualizar"
                      : sheetConfig.lastSyncAt
                        ? ` · Últ. act. ${new Date(sheetConfig.lastSyncAt).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}`
                        : " · Listo para sincronizar"}
                </span>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                disabled={sheetSyncing}
                onClick={() => sincronizarGoogleSheet(sheetConfig, { interactivo: true, silencioso: false })}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "5px 10px",
                  fontSize: 11.5,
                  fontWeight: 600,
                  borderRadius: 7,
                  border: "1px solid var(--sage)",
                  background: "var(--sage-bg)",
                  color: "var(--sage)",
                  cursor: sheetSyncing ? "wait" : "pointer",
                }}
              >
                <RefreshCw size={12} className={sheetSyncing ? "animate-spin" : ""} />
                {sheetNeedsAuth ? "Reconectar y sincronizar" : "Sincronizar ahora"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSheetUrlInput(sheetConfig.url || "");
                  setSheetError(null);
                  setShowSheetModal(true);
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "5px 9px",
                  fontSize: 11.5,
                  borderRadius: 7,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                <Link2 size={12} /> Cambiar
              </button>
              <button
                type="button"
                onClick={handleDesconectarSheet}
                title="Desconectar Google Sheets"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "5px 7px",
                  borderRadius: 7,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                <Unlink size={12} />
              </button>
            </div>
          </div>
        )}

        {sheetError && !showSheetModal && (
          <div
            style={{
              padding: "8px 12px",
              borderRadius: 8,
              background: "var(--stamp-bg, rgba(239,68,68,0.1))",
              border: "1px solid var(--stamp)",
              color: "var(--stamp)",
              fontSize: 12,
              display: "flex",
              alignItems: "center",
              gap: 7,
            }}
          >
            <AlertCircle size={14} /> {sheetError}
          </div>
        )}
      </div>

      {/* Mensajes de estado */}
      {mensaje && (
        <div
          style={{
            marginBottom: 12,
            padding: "10px 12px",
            borderRadius: 9,
            background: "var(--sage-bg)",
            border: "1px solid var(--sage)",
            color: "var(--sage)",
            fontSize: 12.5,
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Check size={15} /> {mensaje}
        </div>
      )}
      {errorGlobal && (
        <div
          style={{
            marginBottom: 12,
            padding: "10px 12px",
            borderRadius: 9,
            background: "var(--stamp-bg, rgba(239,68,68,0.12))",
            border: "1px solid var(--stamp)",
            color: "var(--stamp)",
            fontSize: 12.5,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <AlertCircle size={15} /> {errorGlobal}
        </div>
      )}

      {/* Filtros y búsqueda */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {[
            { id: "todos", label: `Todos (${resumen.total})` },
            { id: "deseados", label: `Deseados (${resumen.pendientes})` },
            { id: "alcanzan", label: `Listos para canjear (${resumen.alcanzan})` },
            { id: "canjeados", label: `Canjeados (${resumen.canjeados})` },
          ].map((f) => {
            const activo = filtroEstado === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltroEstado(f.id)}
                style={{
                  padding: "6px 11px",
                  fontSize: 12,
                  fontWeight: activo ? 700 : 500,
                  borderRadius: 8,
                  border: activo ? "1.5px solid var(--sage)" : "1px solid var(--line)",
                  background: activo ? "var(--sage-bg)" : "var(--card)",
                  color: activo ? "var(--sage)" : "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div style={{ position: "relative", minWidth: 210, flex: "1 1 210px", maxWidth: 320 }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--ink-soft)" }} />
          <input
            type="text"
            placeholder="Buscar producto…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            style={{
              width: "100%",
              padding: "7px 10px 7px 32px",
              fontSize: 12.5,
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--card)",
              color: "var(--ink)",
            }}
          />
        </div>
      </div>

      {/* Grilla responsiva de productos */}
      {itemsFiltrados.length === 0 ? (
        <div
          style={{
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 12,
            padding: "2.5rem 1rem",
            textAlign: "center",
            color: "var(--ink-soft)",
            fontSize: 13,
          }}
        >
          <Package size={32} style={{ opacity: 0.45, marginBottom: 8 }} />
          <div>No hay productos en esta vista.</div>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(265px, 1fr))",
            gap: 14,
          }}
        >
          {itemsFiltrados.map((item) => {
            const esCanjeado = item.estado === "canjeado" || item.estado === "comprado";
            return (
              <article
                key={item.id}
                style={{
                  background: "var(--card)",
                  border: esCanjeado
                    ? "1.5px solid var(--sage)"
                    : item.alcanzaPuntos
                      ? "1.5px solid var(--blue)"
                      : "1px solid var(--line)",
                  borderRadius: 12,
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                  opacity: esCanjeado ? 0.92 : 1,
                }}
              >
                {/* Foto del producto */}
                <div
                  style={{
                    position: "relative",
                    width: "100%",
                    aspectRatio: "4 / 3",
                    background: "#ffffff",
                    padding: 10,
                    overflow: "hidden",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderBottom: "1px solid var(--line)",
                  }}
                >
                  {(() => {
                    const fallbackImg = resolverImagenDeseo(item, true);
                    const srcFinal = brokenImages[item.id] ? fallbackImg : item.imgSrc;
                    return srcFinal ? (
                      <img
                        src={srcFinal}
                        alt={item.producto}
                        loading="lazy"
                        onError={() => {
                          if (!brokenImages[item.id] && fallbackImg !== item.imgSrc) {
                            setBrokenImages((prev) => ({ ...prev, [item.id]: true }));
                          }
                        }}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "contain",
                          objectPosition: "center",
                          display: "block",
                        }}
                      />
                    ) : (
                      <Package size={38} style={{ color: "var(--ink-soft)", opacity: 0.4 }} />
                    );
                  })()}

                  {item.descuentoPct > 0 && !esCanjeado && (
                    <span
                      className="despensa-mono"
                      style={{
                        position: "absolute",
                        top: 8,
                        left: 8,
                        padding: "3px 7px",
                        borderRadius: 6,
                        fontSize: 11,
                        fontWeight: 700,
                        background: "var(--stamp)",
                        color: "#fff",
                      }}
                    >
                      -{item.descuentoPct}%
                    </span>
                  )}

                  {esCanjeado && (
                    <span
                      style={{
                        position: "absolute",
                        top: 8,
                        left: 8,
                        padding: "3px 8px",
                        borderRadius: 6,
                        fontSize: 11,
                        fontWeight: 700,
                        background: "var(--sage)",
                        color: "#fff",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <Check size={12} /> Canjeado
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => dispararSubidaFotoRapida(item)}
                    disabled={subiendoFotoId === item.id}
                    title="Cambiar o subir foto del producto"
                    style={{
                      position: "absolute",
                      bottom: 8,
                      right: 8,
                      width: 32,
                      height: 32,
                      borderRadius: "50%",
                      border: "1px solid var(--line)",
                      background: "var(--card)",
                      color: "var(--ink)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                      boxShadow: "0 2px 6px rgba(0,0,0,0.2)",
                    }}
                  >
                    <Camera size={14} />
                  </button>
                </div>

                {/* Cuerpo */}
                <div style={{ padding: 13, display: "flex", flexDirection: "column", gap: 9, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 6 }}>
                    <h3
                      style={{
                        margin: 0,
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: "var(--ink)",
                        lineHeight: 1.35,
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                      title={item.producto}
                    >
                      {item.producto}
                    </h3>
                    {item.enlace && (
                      <a
                        href={item.enlace}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir en Amazon / tienda"
                        style={{ color: "var(--blue)", flexShrink: 0, padding: 2 }}
                      >
                        <ExternalLink size={15} />
                      </a>
                    )}
                  </div>

                  {/* Precios y envío */}
                  <div
                    style={{
                      background: "var(--paper)",
                      border: "1px solid var(--line)",
                      borderRadius: 8,
                      padding: "8px 10px",
                      fontSize: 12,
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 6 }}>
                      <span style={{ color: "var(--ink-soft)" }}>Precio oferta</span>
                      <span className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)" }}>
                        {item.precioListaUSD && item.precioListaUSD > item.precioOfertaUSD && (
                          <span style={{ fontSize: 10.5, color: "var(--ink-soft)", textDecoration: "line-through", marginRight: 6, fontWeight: 400 }}>
                            {fmtUSD(item.precioListaUSD)}
                          </span>
                        )}
                        {fmtUSD(item.precioOfertaUSD)}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <span style={{ color: "var(--ink-soft)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Truck size={11} /> FigiBox ({Number(item.pesoLb || 0).toFixed(2)} lb)
                      </span>
                      <span className="despensa-mono" style={{ color: "var(--ink-soft)" }}>
                        {fmtUSD(item.envioEstimadoUSD)}
                      </span>
                    </div>
                    <div
                      style={{
                        borderTop: "1px solid var(--line)",
                        paddingTop: 5,
                        marginTop: 2,
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        gap: 6,
                      }}
                    >
                      <span style={{ fontWeight: 600, color: "var(--ink)" }}>Total estimado</span>
                      <div style={{ textAlign: "right" }}>
                        <div className="despensa-mono" style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>
                          {fmtUSD(item.totalUSD)}
                        </div>
                        <div className="despensa-mono" style={{ fontSize: 11, color: "var(--sage)", fontWeight: 600 }}>
                          {fmtDOP(item.totalDOP)} ({item.totalDOP.toLocaleString("es")} pts)
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Progreso hacia los puntos requeridos */}
                  {!esCanjeado ? (
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 4 }}>
                        <span style={{ color: item.alcanzaPuntos ? "var(--sage)" : "var(--ink-soft)", fontWeight: item.alcanzaPuntos ? 700 : 500 }}>
                          {item.alcanzaPuntos ? "¡Puntos suficientes!" : `Te faltan ${item.faltanPuntos.toLocaleString("es")} pts`}
                        </span>
                        <span className="despensa-mono" style={{ color: "var(--ink-soft)" }}>{item.progresoPct}%</span>
                      </div>
                      <div style={{ width: "100%", height: 6, borderRadius: 4, background: "var(--line)", overflow: "hidden" }}>
                        <div
                          style={{
                            width: `${item.progresoPct}%`,
                            height: "100%",
                            borderRadius: 4,
                            background: item.alcanzaPuntos ? "var(--sage)" : "var(--blue)",
                            transition: "width 0.25s ease",
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        fontSize: 11.5,
                        color: "var(--sage)",
                        background: "var(--sage-bg)",
                        padding: "6px 9px",
                        borderRadius: 7,
                      }}
                    >
                      Canjeado por <strong>{(item.canjeadoPuntos || item.totalDOP).toLocaleString("es")} pts</strong>
                      {item.canjeadoCategoria ? ` en "${item.canjeadoCategoria}"` : ""}
                      {item.canjeadoPeriodo ? ` (${item.canjeadoPeriodo})` : ""}
                    </div>
                  )}

                  {item.notas && (
                    <div style={{ fontSize: 11.5, color: "var(--ink-soft)", fontStyle: "italic" }}>{item.notas}</div>
                  )}

                  {/* Acciones */}
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: "auto", paddingTop: 4 }}>
                    {!esCanjeado ? (
                      <button
                        type="button"
                        onClick={() => abrirModalCanje(item)}
                        style={{
                          flex: 1,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                          padding: "8px 10px",
                          fontSize: 12,
                          fontWeight: 700,
                          borderRadius: 8,
                          border: "none",
                          background: item.alcanzaPuntos ? "var(--sage)" : "var(--paper)",
                          color: item.alcanzaPuntos ? "#fff" : "var(--ink-soft)",
                          cursor: "pointer",
                        }}
                      >
                        <Gift size={14} /> Canjear puntos
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRevertirEstado(item)}
                        style={{
                          flex: 1,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 5,
                          padding: "8px 10px",
                          fontSize: 12,
                          fontWeight: 600,
                          borderRadius: 8,
                          border: "1px solid var(--line)",
                          background: "var(--paper)",
                          color: "var(--ink-soft)",
                          cursor: "pointer",
                        }}
                      >
                        <RotateCcw size={13} /> Volver a deseos
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => abrirEditar(item)}
                      title="Editar"
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 8,
                        border: "1px solid var(--line)",
                        background: "var(--paper)",
                        color: "var(--ink-soft)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEliminar(item)}
                      title="Eliminar"
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 8,
                        border: "1px solid var(--line)",
                        background: "var(--paper)",
                        color: "var(--stamp)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Agregar / Editar */}
      {showFormModal &&
        createPortal(
          <div
            onClick={() => setShowFormModal(false)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.6)",
              zIndex: 400,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: 500,
                maxHeight: "90vh",
                overflowY: "auto",
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 14,
                padding: 18,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                <h3 className="despensa-tab-font" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                  {editItem ? "Editar producto" : "Agregar a lista de deseos"}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  style={{ width: 30, height: 30, borderRadius: "50%", border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                  <X size={15} />
                </button>
              </div>

              <form onSubmit={handleGuardarForm} style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                {/* Foto */}
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div
                    style={{
                      width: 72,
                      height: 72,
                      borderRadius: 10,
                      border: "1px solid var(--line)",
                      background: "#ffffff",
                      padding: 4,
                      overflow: "hidden",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {fotoPreview ? (
                      <img
                        src={fotoPreview}
                        alt="Vista previa"
                        style={{ width: "100%", height: "100%", objectFit: "contain", objectPosition: "center", display: "block" }}
                      />
                    ) : (
                      <Package size={26} style={{ color: "var(--ink-soft)", opacity: 0.45 }} />
                    )}
                  </div>
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        width: "fit-content",
                        padding: "6px 11px",
                        fontSize: 12,
                        fontWeight: 600,
                        borderRadius: 8,
                        border: "1px solid var(--line)",
                        background: "var(--paper)",
                        color: "var(--ink)",
                        cursor: "pointer",
                      }}
                    >
                      <Camera size={13} /> Subir foto
                      <input type="file" accept="image/*" onChange={handleSeleccionFotoModal} style={{ display: "none" }} />
                    </label>
                    <input
                      type="url"
                      placeholder="O pega el enlace directo de una imagen (opcional)"
                      value={form.imagenUrl}
                      onChange={(e) => {
                        setForm((p) => ({ ...p, imagenUrl: e.target.value }));
                        if (!fotoFile && e.target.value.trim()) setFotoPreview(e.target.value.trim());
                      }}
                      style={{ width: "100%", padding: "6px 9px", fontSize: 12, borderRadius: 7, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Producto *</label>
                  <input
                    required
                    type="text"
                    value={form.producto}
                    onChange={(e) => setForm((p) => ({ ...p, producto: e.target.value }))}
                    placeholder="Ej. GOOLOO A3 12V..."
                    style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Enlace (Amazon u otra tienda)</label>
                  <input
                    type="url"
                    value={form.enlace}
                    onChange={(e) => setForm((p) => ({ ...p, enlace: e.target.value }))}
                    placeholder="https://www.amazon.com/dp/..."
                    style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Precio oferta (USD) *</label>
                    <input
                      required
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.precioOfertaUSD}
                      onChange={(e) => setForm((p) => ({ ...p, precioOfertaUSD: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Precio lista (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.precioListaUSD}
                      onChange={(e) => setForm((p) => ({ ...p, precioListaUSD: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>Peso (lb)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.pesoLb}
                      onChange={(e) => actualizarPesoOTarifa("pesoLb", e.target.value)}
                      style={{ width: "100%", padding: "7px 8px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>Tarifa FigiBox</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.tarifaFigiBox}
                      onChange={(e) => actualizarPesoOTarifa("tarifaFigiBox", e.target.value)}
                      style={{ width: "100%", padding: "7px 8px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>Envío (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.envioEstimadoUSD}
                      onChange={(e) => setForm((p) => ({ ...p, envioEstimadoUSD: e.target.value }))}
                      style={{ width: "100%", padding: "7px 8px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Notas (opcional)</label>
                  <input
                    type="text"
                    value={form.notas}
                    onChange={(e) => setForm((p) => ({ ...p, notas: e.target.value }))}
                    placeholder="Color, prioridad, motivo…"
                    style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  />
                </div>

                {(() => {
                  const totalUSDPrev =
                    (Number(form.precioOfertaUSD) || 0) +
                    (form.envioEstimadoUSD !== ""
                      ? Number(form.envioEstimadoUSD) || 0
                      : calcularEnvioFigiBox(form.pesoLb, form.tarifaFigiBox));
                  const totalDOPPrev = calcularCostoDOP(totalUSDPrev, tasaUSD);
                  return (
                    <div
                      style={{
                        background: "var(--paper)",
                        border: "1px solid var(--line)",
                        borderRadius: 8,
                        padding: "8px 10px",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontSize: 12.5,
                      }}
                    >
                      <span style={{ color: "var(--ink-soft)" }}>Total estimado (pts necesarios)</span>
                      <span className="despensa-mono" style={{ fontWeight: 700, color: "var(--sage)" }}>
                        {fmtUSD(totalUSDPrev)} · {fmtDOP(totalDOPPrev)}
                      </span>
                    </div>
                  );
                })()}

                {formError && <div style={{ fontSize: 12, color: "var(--stamp)" }}>{formError}</div>}

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={() => setShowFormModal(false)}
                    style={{ padding: "8px 14px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingForm}
                    style={{ padding: "8px 16px", fontSize: 12.5, fontWeight: 600, borderRadius: 8, border: "none", background: "var(--sage)", color: "#fff", cursor: savingForm ? "not-allowed" : "pointer" }}
                  >
                    {savingForm ? "Guardando…" : editItem ? "Guardar cambios" : "Agregar"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Importar CSV */}
      {showImportModal &&
        createPortal(
          <div
            onClick={() => setShowImportModal(false)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.6)",
              zIndex: 400,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: 480,
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 14,
                padding: 18,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <h3 className="despensa-tab-font" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                  Importar lista de deseos (CSV)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  style={{ width: 30, height: 30, borderRadius: "50%", border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                  <X size={15} />
                </button>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "7px 12px",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 8,
                    border: "1px solid var(--line)",
                    background: "var(--paper)",
                    color: "var(--ink)",
                    cursor: "pointer",
                  }}
                >
                  <Upload size={13} /> Subir archivo CSV
                  <input type="file" accept=".csv,.tsv,.txt" onChange={handleArchivoCSV} style={{ display: "none" }} />
                </label>
                <button
                  type="button"
                  onClick={handleRestaurarIniciales}
                  disabled={importingCsv}
                  style={{
                    padding: "7px 12px",
                    fontSize: 12,
                    borderRadius: 8,
                    border: "1px solid var(--line)",
                    background: "transparent",
                    color: "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  Cargar productos originales
                </button>
              </div>

              <textarea
                rows={5}
                placeholder="Pega aquí tus filas CSV (ID, Producto, Precio oferta (USD), Precio lista (USD), Enlace, Peso, Tarifa, Envío, Total, URL imagen)…"
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                style={{ width: "100%", padding: 9, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", fontSize: 12, resize: "vertical" }}
              />
              {importError && <div style={{ marginTop: 6, fontSize: 12, color: "var(--stamp)" }}>{importError}</div>}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  style={{ padding: "8px 14px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!csvText.trim() || importingCsv}
                  onClick={() => handleImportarTextoCSV(csvText)}
                  style={{ padding: "8px 16px", fontSize: 12.5, fontWeight: 600, borderRadius: 8, border: "none", background: "var(--sage)", color: "#fff", cursor: csvText.trim() && !importingCsv ? "pointer" : "not-allowed", opacity: csvText.trim() ? 1 : 0.6 }}
                >
                  {importingCsv ? "Importando…" : "Importar"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Canjear por puntos y agregar al presupuesto */}
      {canjeItem &&
        createPortal(
          <div
            onClick={() => setCanjeItem(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.6)",
              zIndex: 400,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: 480,
                maxHeight: "90vh",
                overflowY: "auto",
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 14,
                padding: 18,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <h3 className="despensa-tab-font" style={{ margin: 0, fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", gap: 7 }}>
                  <Sparkles size={16} style={{ color: "var(--sage)" }} /> Canjear puntos para presupuesto
                </h3>
                <button
                  type="button"
                  onClick={() => setCanjeItem(null)}
                  style={{ width: 30, height: 30, borderRadius: "50%", border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                  <X size={15} />
                </button>
              </div>

              <div style={{ display: "flex", gap: 11, alignItems: "center", background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 10, padding: 10, marginBottom: 12 }}>
                <div style={{ width: 54, height: 54, borderRadius: 8, overflow: "hidden", background: "#ffffff", padding: 3, border: "1px solid var(--line)", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {canjeItem.imgSrc ? (
                    <img
                      src={canjeItem.imgSrc}
                      alt={canjeItem.producto}
                      style={{ width: "100%", height: "100%", objectFit: "contain", objectPosition: "center", display: "block" }}
                    />
                  ) : (
                    <Package size={22} style={{ opacity: 0.4 }} />
                  )}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", lineHeight: 1.3 }}>{canjeItem.producto}</div>
                  <div className="despensa-mono" style={{ fontSize: 12, color: "var(--sage)", fontWeight: 700, marginTop: 2 }}>
                    {fmtUSD(canjeItem.totalUSD)} ≈ {canjeItem.totalDOP.toLocaleString("es")} pts (RD$ {canjeItem.totalDOP.toLocaleString("es")})
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 8,
                  marginBottom: 12,
                }}
              >
                <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: "8px 10px" }}>
                  <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Tus puntos actuales</div>
                  <div className="despensa-mono" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)" }}>
                    {puntosDispInt.toLocaleString("es")} pts
                  </div>
                </div>
                <div
                  style={{
                    background: canjeItem.alcanzaPuntos ? "var(--sage-bg)" : "var(--amber-bg)",
                    border: canjeItem.alcanzaPuntos ? "1px solid var(--sage)" : "1px solid var(--amber)",
                    borderRadius: 8,
                    padding: "8px 10px",
                  }}
                >
                  <div style={{ fontSize: 11, color: canjeItem.alcanzaPuntos ? "var(--sage)" : "var(--amber)" }}>
                    {canjeItem.alcanzaPuntos ? "Te quedarían" : "Te faltan"}
                  </div>
                  <div className="despensa-mono" style={{ fontSize: 16, fontWeight: 700, color: canjeItem.alcanzaPuntos ? "var(--sage)" : "var(--amber)" }}>
                    {canjeItem.alcanzaPuntos
                      ? `${(puntosDispInt - canjeItem.totalDOP).toLocaleString("es")} pts`
                      : `${canjeItem.faltanPuntos.toLocaleString("es")} pts`}
                  </div>
                </div>
              </div>

              <form onSubmit={handleConfirmarCanje} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>
                    Categoría de presupuesto destino (sin generar puntos)
                  </label>
                  <select
                    value={canjeCategoria}
                    onChange={(e) => setCanjeCategoria(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  >
                    {categoriasCanjeables.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 0.8fr", gap: 8 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>Mes</label>
                    <select
                      value={canjeMonth}
                      onChange={(e) => setCanjeMonth(Number(e.target.value))}
                      style={{ width: "100%", padding: "7px 8px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    >
                      {NOMBRES_MES.map((m, idx) => (
                        <option key={m} value={idx + 1}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>Quincena</label>
                    <select
                      value={canjeQuincena}
                      onChange={(e) => setCanjeQuincena(e.target.value)}
                      style={{ width: "100%", padding: "7px 8px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    >
                      <option value="Q1">Q1</option>
                      <option value="Q2">Q2</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>Año</label>
                    <input
                      type="number"
                      min="2024"
                      max="2035"
                      value={canjeYear}
                      onChange={(e) => setCanjeYear(Number(e.target.value))}
                      style={{ width: "100%", padding: "7px 8px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Nota del canje</label>
                  <input
                    type="text"
                    value={canjeNota}
                    onChange={(e) => setCanjeNota(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  />
                </div>

                {canjeError && (
                  <div style={{ fontSize: 12, color: "var(--stamp)", background: "var(--stamp-bg, rgba(239,68,68,0.1))", padding: "8px 10px", borderRadius: 8 }}>
                    {canjeError}
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={() => setCanjeItem(null)}
                    style={{ padding: "8px 14px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={canjeSaving || !canjeItem.alcanzaPuntos}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 16px",
                      fontSize: 12.5,
                      fontWeight: 700,
                      borderRadius: 8,
                      border: "none",
                      background: canjeItem.alcanzaPuntos ? "var(--sage)" : "var(--line)",
                      color: canjeItem.alcanzaPuntos ? "#fff" : "var(--ink-soft)",
                      cursor: canjeItem.alcanzaPuntos && !canjeSaving ? "pointer" : "not-allowed",
                    }}
                  >
                    <Gift size={14} />
                    {canjeSaving ? "Canjeando…" : `Canjear ${canjeItem.totalDOP.toLocaleString("es")} pts`}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Conectar Google Sheets */}
      {showSheetModal &&
        createPortal(
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.5)",
              zIndex: 1300,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
            onClick={() => !sheetSyncing && setShowSheetModal(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: 480,
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 14,
                padding: 18,
                color: "var(--ink)",
                boxShadow: "0 20px 45px rgba(0,0,0,0.28)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", gap: 7 }}>
                  <FileSpreadsheet size={18} style={{ color: "var(--sage)" }} /> Conectar Google Sheets
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSheetModal(false)}
                  style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 4 }}
                >
                  <X size={18} />
                </button>
              </div>
              <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "var(--ink-soft)", lineHeight: 1.45 }}>
                Pega el enlace de tu archivo de Google Sheets. La app leerá automáticamente tus productos, precios, envío y la columna <strong>URL foto del producto</strong> cada vez que abras la lista o cada 2 minutos.
              </p>
              <form onSubmit={handleConectarGoogleSheet} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>
                    Enlace de Google Sheets
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    value={sheetUrlInput}
                    onChange={(e) => setSheetUrlInput(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "9px 11px",
                      fontSize: 12.5,
                      borderRadius: 8,
                      border: "1px solid var(--line)",
                      background: "var(--paper)",
                      color: "var(--ink)",
                    }}
                  />
                </div>
                {sheetError && (
                  <div style={{ fontSize: 12, color: "var(--stamp)", background: "var(--stamp-bg, rgba(239,68,68,0.1))", padding: "8px 10px", borderRadius: 8 }}>
                    {sheetError}
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={() => setShowSheetModal(false)}
                    style={{ padding: "8px 14px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={sheetSyncing}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 16px",
                      fontSize: 12.5,
                      fontWeight: 700,
                      borderRadius: 8,
                      border: "none",
                      background: "var(--sage)",
                      color: "#fff",
                      cursor: sheetSyncing ? "wait" : "pointer",
                    }}
                  >
                    <RefreshCw size={14} className={sheetSyncing ? "animate-spin" : ""} />
                    {sheetSyncing ? "Sincronizando…" : "Conectar y sincronizar"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
