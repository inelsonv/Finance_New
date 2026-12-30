import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import JsBarcode from "jsbarcode";
import QRCode from "qrcode";
import {
  X,
  CreditCard,
  Camera,
  Upload,
  ScanBarcode,
  Pencil,
  Trash2,
  Copy,
  Check,
  RotateCw,
  Sparkles,
  Sun,
  ArrowRight,
  ShoppingCart,
  Crop,
  Award,
  ChevronDown,
  ChevronUp,
  Plus,
  Gift,
  BookOpen,
  History,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { updateEntidad, uploadTarjetaAfiliadoImage } from "../lib/db";
import { confirm } from "../lib/confirm";
import {
  PLANTILLA_BRAVISIMO,
  aplicarRecorteImagenTarjeta,
  calcularEquivalenciaPesos,
  calcularPorcentajeRetorno,
  calcularPuntosCompra,
  comprimirImagenTarjeta,
  detectarBordesTarjeta,
  detectarCodigoEnImagen,
  esEntidadBravo,
  formatearCodigoLegible,
  normalizarEstadoPuntos,
  normalizarFormatoCodigo,
  normalizarReglasPuntos,
  tieneTarjetaAfiliado,
} from "../lib/tarjetaAfiliado";
import EntidadLogoBadge from "./EntidadLogoBadge.jsx";
import BarcodeScanner from "./BarcodeScanner.jsx";

function formatMoneyRD(n) {
  const v = Number(n) || 0;
  return `RD$${v.toLocaleString("es", { minimumFractionDigits: v % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

function formatFechaCorta(iso) {
  if (!iso) return "";
  const s = String(iso).slice(0, 10);
  const parts = s.split("-");
  if (parts.length !== 3) return s;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function CodigoDigitalPreview({ codigo, formato = "CODE128", compacto = false }) {
  const svgRef = useRef(null);
  const [qrUrl, setQrUrl] = useState("");
  const [renderError, setRenderError] = useState("");
  const clean = String(codigo || "").trim();

  useEffect(() => {
    setRenderError("");
    if (!clean || formato === "NINGUNO") {
      setQrUrl("");
      return;
    }

    if (formato === "QR") {
      let active = true;
      QRCode.toDataURL(clean, {
        width: compacto ? 140 : 200,
        margin: 2,
        color: { dark: "#111111", light: "#ffffff" },
      })
        .then((url) => {
          if (active) setQrUrl(url);
        })
        .catch(() => {
          if (active) setRenderError("No se pudo generar el código QR.");
        });
      return () => {
        active = false;
      };
    }

    if (svgRef.current) {
      const usarEan13 = formato === "EAN13" && /^\d{12,13}$/.test(clean);
      try {
        JsBarcode(svgRef.current, clean, {
          format: usarEan13 ? "EAN13" : "CODE128",
          lineColor: "#111111",
          background: "#ffffff",
          width: compacto ? 1.7 : 2.2,
          height: compacto ? 50 : 78,
          displayValue: false,
          margin: compacto ? 6 : 10,
        });
      } catch {
        try {
          JsBarcode(svgRef.current, clean, {
            format: "CODE128",
            lineColor: "#111111",
            background: "#ffffff",
            width: compacto ? 1.7 : 2.2,
            height: compacto ? 50 : 78,
            displayValue: false,
            margin: compacto ? 6 : 10,
          });
        } catch {
          setRenderError("El código tiene caracteres no soportados por código de barras. Prueba con QR.");
        }
      }
    }
  }, [clean, formato, compacto]);

  if (!clean || formato === "NINGUNO") return null;

  if (renderError) {
    return (
      <div style={{ fontSize: 12, color: "var(--stamp)", textAlign: "center", padding: "8px 12px" }}>
        {renderError}
      </div>
    );
  }

  if (formato === "QR") {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          background: "#ffffff",
          borderRadius: 10,
          padding: compacto ? 6 : 8,
        }}
      >
        {qrUrl && (
          <img
            src={qrUrl}
            alt="Código QR de tarjeta"
            style={{ width: compacto ? 120 : 165, height: compacto ? 120 : 165, display: "block" }}
          />
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        background: "#ffffff",
        borderRadius: 10,
        padding: compacto ? "4px 6px" : "6px 8px",
        overflow: "hidden",
        width: "100%",
      }}
    >
      <svg ref={svgRef} style={{ maxWidth: "100%", height: "auto", display: "block" }} />
    </div>
  );
}

/**
 * Modal interactivo para ajustar manualmente (o re-detectar automáticamente)
 * los bordes de recorte de una imagen de tarjeta.
 */
export function CardCropModal({ imageUrl, initialRect, ladoLabel, acabadoDigital = false, onApply, onClose }) {
  const stageRef = useRef(null);
  const imgRef = useRef(null);
  const dragStateRef = useRef(null);
  const previewSrc =
    imageUrl && !String(imageUrl).startsWith("data:") && !String(imageUrl).startsWith("blob:") && !String(imageUrl).startsWith("/")
      ? `/api/imagen-proxy?url=${encodeURIComponent(imageUrl)}`
      : imageUrl;
  const [rect, setRect] = useState(
    initialRect && initialRect.w > 0.08 && initialRect.h > 0.08
      ? initialRect
      : { x: 0.04, y: 0.06, w: 0.92, h: 0.88 }
  );
  const [applying, setApplying] = useState(false);

  const clampRect = (r) => {
    const minSize = 0.12;
    let x = Math.max(0, Math.min(1 - minSize, r.x));
    let y = Math.max(0, Math.min(1 - minSize, r.y));
    let w = Math.max(minSize, Math.min(1 - x, r.w));
    let h = Math.max(minSize, Math.min(1 - y, r.h));
    return { x, y, w, h };
  };

  useEffect(() => {
    const onMove = (e) => {
      const ds = dragStateRef.current;
      if (!ds || !stageRef.current) return;
      const box = stageRef.current.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const dx = (e.clientX - ds.startX) / box.width;
      const dy = (e.clientY - ds.startY) / box.height;
      const s = ds.startRect;
      const minS = 0.12;

      let next = { ...s };
      if (ds.mode === "move") {
        next.x = Math.max(0, Math.min(1 - s.w, s.x + dx));
        next.y = Math.max(0, Math.min(1 - s.h, s.y + dy));
      } else {
        let left = s.x;
        let right = s.x + s.w;
        let top = s.y;
        let bottom = s.y + s.h;

        if (ds.mode.includes("w")) left = Math.max(0, Math.min(right - minS, s.x + dx));
        if (ds.mode.includes("e")) right = Math.min(1, Math.max(left + minS, s.x + s.w + dx));
        if (ds.mode.includes("n")) top = Math.max(0, Math.min(bottom - minS, s.y + dy));
        if (ds.mode.includes("s")) bottom = Math.min(1, Math.max(top + minS, s.y + s.h + dy));

        next = { x: left, y: top, w: right - left, h: bottom - top };
      }
      setRect(clampRect(next));
    };

    const onUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, []);

  const startDrag = (mode, e) => {
    e.preventDefault();
    e.stopPropagation();
    dragStateRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startRect: { ...rect },
    };
  };

  const handleAutoDetect = () => {
    if (!imgRef.current) return;
    const detected = detectarBordesTarjeta(imgRef.current);
    if (detected) {
      setRect(clampRect(detected));
    } else {
      setRect({ x: 0, y: 0, w: 1, h: 1 });
    }
  };

  const handleConfirm = async () => {
    setApplying(true);
    try {
      const croppedUrl = await aplicarRecorteImagenTarjeta(imageUrl, rect, {
        limpiarBordes: true,
        acabadoDigital,
      });
      onApply(croppedUrl, rect);
    } finally {
      setApplying(false);
    }
  };

  const handles = [
    { id: "nw", style: { top: -8, left: -8, cursor: "nwse-resize" } },
    { id: "ne", style: { top: -8, right: -8, cursor: "nesw-resize" } },
    { id: "sw", style: { bottom: -8, left: -8, cursor: "nesw-resize" } },
    { id: "se", style: { bottom: -8, right: -8, cursor: "nwse-resize" } },
  ];

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1350,
        background: "rgba(10, 14, 22, 0.86)",
        backdropFilter: "blur(5px)",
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
          maxWidth: 460,
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: 16,
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: "var(--ink)" }}>
              Ajustar bordes · {ladoLabel}
            </div>
            <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
              Arrastra las esquinas o el recuadro para quitar cualquier sobrante.
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--paper)",
              color: "var(--ink-soft)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <X size={15} />
          </button>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            background: "#0f172a",
            borderRadius: 12,
            padding: 10,
            overflow: "hidden",
          }}
        >
          <div
            ref={stageRef}
            style={{
              position: "relative",
              display: "inline-block",
              maxWidth: "100%",
              maxHeight: "55dvh",
              touchAction: "none",
              userSelect: "none",
            }}
          >
            <img
              ref={imgRef}
              src={previewSrc}
              alt="Recortar tarjeta"
              draggable={false}
              style={{
                display: "block",
                maxWidth: "100%",
                maxHeight: "55dvh",
                objectFit: "contain",
              }}
            />

            {/* Marco de recorte interactivo con sombra exterior */}
            <div
              onPointerDown={(e) => startDrag("move", e)}
              style={{
                position: "absolute",
                left: `${rect.x * 100}%`,
                top: `${rect.y * 100}%`,
                width: `${rect.w * 100}%`,
                height: `${rect.h * 100}%`,
                border: "2px solid #22c55e",
                borderRadius: 12,
                boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.56)",
                cursor: "move",
                boxSizing: "border-box",
              }}
            >
              {handles.map((h) => (
                <div
                  key={h.id}
                  onPointerDown={(e) => startDrag(h.id, e)}
                  style={{
                    position: "absolute",
                    width: 18,
                    height: 18,
                    borderRadius: "50%",
                    background: "#22c55e",
                    border: "2.5px solid #ffffff",
                    boxShadow: "0 2px 6px rgba(0,0,0,0.45)",
                    ...h.style,
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handleAutoDetect}
            style={{
              flex: 1,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 5,
              padding: "7px 10px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--paper)",
              color: "var(--ink)",
              cursor: "pointer",
            }}
          >
            <Sparkles size={13} /> Auto-detectar
          </button>
          <button
            type="button"
            onClick={() => setRect({ x: 0, y: 0, w: 1, h: 1 })}
            style={{
              padding: "7px 10px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--paper)",
              color: "var(--ink-soft)",
              cursor: "pointer",
            }}
          >
            Imagen completa
          </button>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            disabled={applying}
            onClick={handleConfirm}
            style={{
              flex: 1,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "10px 14px",
              fontSize: 13,
              fontWeight: 700,
              borderRadius: 9,
              border: "none",
              background: "var(--sage)",
              color: "#ffffff",
              cursor: applying ? "wait" : "pointer",
            }}
          >
            <Check size={15} /> {applying ? "Recortando…" : "Aplicar recorte"}
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "10px 14px",
              fontSize: 13,
              fontWeight: 500,
              borderRadius: 9,
              border: "1px solid var(--line)",
              background: "var(--paper)",
              color: "var(--ink-soft)",
              cursor: "pointer",
            }}
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function CardPhotoSlot({
  label,
  sublabel,
  value,
  autoRecortado,
  badgeLabel = "Bordes recortados",
  processingLabel = "Detectando bordes…",
  processing,
  onSelectFile,
  onAdjustCrop,
  onClear,
}) {
  const camRef = useRef(null);
  const fileRef = useRef(null);

  const handleInputChange = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) onSelectFile(f);
  };

  return (
    <div
      style={{
        border: "1px solid var(--line)",
        borderRadius: 12,
        background: "var(--paper)",
        padding: 10,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>{label}</div>
          <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>{sublabel}</div>
        </div>
        {value && (
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <button
              type="button"
              onClick={onAdjustCrop}
              title={`Recortar o ajustar bordes (${label.toLowerCase()})`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "3px 7px",
                height: 24,
                borderRadius: 6,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--ink)",
                fontSize: 10.5,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Crop size={11} /> Recortar
            </button>
            <button
              type="button"
              onClick={onClear}
              title={`Quitar ${label.toLowerCase()}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 24,
                height: 24,
                borderRadius: 6,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--stamp)",
                cursor: "pointer",
              }}
            >
              <X size={13} />
            </button>
          </div>
        )}
      </div>

      <div
        style={{
          aspectRatio: "1.586 / 1",
          width: "100%",
          borderRadius: 12,
          border: value ? "1px solid rgba(15, 23, 42, 0.14)" : "1.5px dashed var(--line)",
          background: value ? "#0f172a" : "var(--card)",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        {value ? (
          <>
            <img
              src={value}
              alt={label}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                display: "block",
                transform: "scale(1.015)",
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: 12,
                boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.16)",
                pointerEvents: "none",
              }}
            />
            {autoRecortado && (
              <span
                style={{
                  position: "absolute",
                  bottom: 6,
                  left: 6,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "2px 7px",
                  borderRadius: 99,
                  background: "rgba(15, 23, 42, 0.78)",
                  color: "#ffffff",
                  fontSize: 10,
                  fontWeight: 600,
                }}
              >
                <Sparkles size={10} /> {badgeLabel}
              </span>
            )}
          </>
        ) : (
          <div style={{ textAlign: "center", padding: 10, color: "var(--ink-soft)", fontSize: 11.5 }}>
            <CreditCard size={22} style={{ opacity: 0.45, marginBottom: 4 }} />
            <div>{processing ? processingLabel : "Sin foto cargada"}</div>
          </div>
        )}
      </div>

      <input
        ref={camRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleInputChange}
        style={{ display: "none" }}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        onChange={handleInputChange}
        style={{ display: "none" }}
      />

      <div style={{ display: "flex", gap: 6 }}>
        <button
          type="button"
          disabled={processing}
          onClick={() => camRef.current?.click()}
          style={{
            flex: 1,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 5,
            padding: "7px 8px",
            fontSize: 11.5,
            fontWeight: 600,
            background: "var(--ink)",
            color: "var(--paper)",
            border: "none",
            borderRadius: 8,
            cursor: processing ? "wait" : "pointer",
          }}
        >
          <Camera size={13} /> Cámara
        </button>
        <button
          type="button"
          disabled={processing}
          onClick={() => fileRef.current?.click()}
          style={{
            flex: 1,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 5,
            padding: "7px 8px",
            fontSize: 11.5,
            fontWeight: 600,
            background: "var(--card)",
            color: "var(--ink)",
            border: "1px solid var(--line)",
            borderRadius: 8,
            cursor: processing ? "wait" : "pointer",
          }}
        >
          <Upload size={13} /> Subir
        </button>
      </div>
    </div>
  );
}

export default function TarjetaAfiliadoModal({
  entidad,
  initialMode = "ver",
  onClose,
  onSaved,
  checkoutFlow = null, // { onContinuarPago, onSeguirComprando } | null
}) {
  const tieneTarjeta = tieneTarjetaAfiliado(entidad);
  const [modo, setModo] = useState(tieneTarjeta && initialMode === "ver" ? "ver" : "editar");

  const inicial = entidad?.tarjetaAfiliado || {};
  const [nombre, setNombre] = useState(inicial.nombre || "");
  const [codigo, setCodigo] = useState(inicial.codigo || "");
  const [formatoCodigo, setFormatoCodigo] = useState(inicial.formatoCodigo || "CODE128");
  const [imagenFrente, setImagenFrente] = useState(inicial.imagenFrente || "");
  const [imagenReverso, setImagenReverso] = useState(inicial.imagenReverso || "");
  const [notas, setNotas] = useState(inicial.notas || "");

  // Imágenes originales sin recorte en sesión para permitir re-ajustar bordes
  const [originalFrente, setOriginalFrente] = useState("");
  const [originalReverso, setOriginalReverso] = useState("");
  const [cropRectFrente, setCropRectFrente] = useState(null);
  const [cropRectReverso, setCropRectReverso] = useState(null);
  const [autoCropInfo, setAutoCropInfo] = useState({ frente: false, reverso: false });
  const [cropModalLado, setCropModalLado] = useState(null); // "frente" | "reverso" | null

  // Reglas de puntos y saldo del programa de lealtad
  const [reglasPuntos, setReglasPuntos] = useState(() =>
    normalizarReglasPuntos(inicial.reglasPuntos)
  );
  const [beneficiosTexto, setBeneficiosTexto] = useState(() =>
    normalizarReglasPuntos(inicial.reglasPuntos).beneficios.join("\n")
  );
  const [normasTexto, setNormasTexto] = useState(() =>
    normalizarReglasPuntos(inicial.reglasPuntos).normas.join("\n")
  );
  const [estadoPuntos, setEstadoPuntos] = useState(() =>
    normalizarEstadoPuntos(inicial.puntos)
  );
  const [saldoEditar, setSaldoEditar] = useState(() =>
    String(normalizarEstadoPuntos(inicial.puntos).saldo)
  );

  // Estados de interacción en vista "ver"
  const [showHistorialPuntos, setShowHistorialPuntos] = useState(false);
  const [showReglasModal, setShowReglasModal] = useState(false);
  const [accionPuntos, setAccionPuntos] = useState(null); // "sumar" | "canjear" | null
  const [montoCompraInput, setMontoCompraInput] = useState("");
  const [puntosManualInput, setPuntosManualInput] = useState("");
  const [notaPuntosInput, setNotaPuntosInput] = useState("");
  const [errorPuntos, setErrorPuntos] = useState("");
  const [guardandoPuntos, setGuardandoPuntos] = useState(false);

  const [procesandoLado, setProcesandoLado] = useState(null); // "frente" | "reverso" | null
  const [avisoDeteccion, setAvisoDeteccion] = useState("");
  const [showLiveScanner, setShowLiveScanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState(false);

  // Estado de rotación 3D de la tarjeta en vista "ver"
  // vistaPrincipal: "tarjeta" (muestra la tarjeta 3D frente/reverso) | "codigo" (código de barras grande)
  const [vistaPrincipal, setVistaPrincipal] = useState(() => {
    const tieneCod =
      Boolean(String(inicial.codigo || "").trim()) && inicial.formatoCodigo !== "NINGUNO";
    if (checkoutFlow && tieneCod) return "codigo";
    if (inicial.imagenFrente || inicial.imagenReverso) return "tarjeta";
    if (tieneCod) return "codigo";
    return "tarjeta";
  });
  const [isFlipped, setIsFlipped] = useState(() => {
    return !inicial.imagenFrente && Boolean(inicial.imagenReverso);
  });
  const [isRotating, setIsRotating] = useState(false);
  const rotateTimerRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !showLiveScanner && !cropModalLado) onClose?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, showLiveScanner, cropModalLado]);

  useEffect(() => {
    return () => {
      if (rotateTimerRef.current) clearTimeout(rotateTimerRef.current);
    };
  }, []);

  const esBravo = useMemo(() => esEntidadBravo(entidad), [entidad]);

  if (!entidad || typeof document === "undefined") return null;

  const nombreMostrar = nombre.trim() || `Tarjeta ${entidad.name || "de afiliado"}`;
  const tieneCodigoDigital = Boolean(codigo.trim()) && formatoCodigo !== "NINGUNO";
  const tieneFrente = Boolean(imagenFrente);
  const tieneReverso = Boolean(imagenReverso);
  const pctRetorno = calcularPorcentajeRetorno(reglasPuntos);

  const dispararRotacion = (nextFlipped) => {
    setVistaPrincipal("tarjeta");
    setIsFlipped((prev) => (typeof nextFlipped === "boolean" ? nextFlipped : !prev));
    setIsRotating(true);
    if (rotateTimerRef.current) clearTimeout(rotateTimerRef.current);
    rotateTimerRef.current = setTimeout(() => setIsRotating(false), 680);
  };

  const manejarImagenLado = async (lado, file) => {
    setError("");
    setAvisoDeteccion("");
    setProcesandoLado(lado);
    try {
      const { dataUrl, originalUrl, cropRect, autoRecortado } = await comprimirImagenTarjeta(file, {
        autoRecortar: true,
      });
      if (lado === "frente") {
        setImagenFrente(dataUrl);
        setOriginalFrente(originalUrl);
        setCropRectFrente(cropRect);
      } else {
        setImagenReverso(dataUrl);
        setOriginalReverso(originalUrl);
        setCropRectReverso(cropRect);
      }
      setAutoCropInfo((prev) => ({ ...prev, [lado]: autoRecortado }));

      // Intentar detectar código de barras o QR automáticamente desde la foto
      const detectado =
        (await detectarCodigoEnImagen(dataUrl)) || (await detectarCodigoEnImagen(originalUrl));
      if (detectado?.codigo) {
        setCodigo(detectado.codigo);
        setFormatoCodigo(detectado.formatoCodigo || "CODE128");
        setAvisoDeteccion(
          `Código detectado automáticamente (${lado}): ${detectado.codigo}${autoRecortado ? " · Bordes recortados" : ""}`
        );
      } else if (autoRecortado) {
        setAvisoDeteccion(
          `Bordes del ${lado === "frente" ? "frente" : "reverso"} detectados y sobrante recortado automáticamente.`
        );
      }
    } catch (err) {
      setError(err?.message || "No se pudo procesar la imagen.");
    } finally {
      setProcesandoLado(null);
    }
  };

  const aplicarPlantillaBravisimo = () => {
    setReglasPuntos({ ...PLANTILLA_BRAVISIMO });
    setBeneficiosTexto(PLANTILLA_BRAVISIMO.beneficios.join("\n"));
    setNormasTexto(PLANTILLA_BRAVISIMO.normas.join("\n"));
    if (!nombre.trim()) setNombre("Bravísima");
  };

  const handleLiveDetected = (text, rawFormat) => {
    const clean = String(text || "").trim();
    if (clean) {
      setCodigo(clean);
      setFormatoCodigo(normalizarFormatoCodigo(rawFormat, clean));
      setAvisoDeteccion(`Código escaneado: ${clean}`);
    }
    setShowLiveScanner(false);
  };

  const resolverUrlImagenTarjeta = async (valor, lado) => {
    const clean = String(valor || "").trim();
    if (!clean) return "";
    if (!clean.startsWith("data:image/") || !entidad.docId) return clean;
    try {
      const resp = await fetch(clean);
      const blob = await resp.blob();
      const url = await uploadTarjetaAfiliadoImage(entidad.docId, lado, blob);
      return url || clean;
    } catch {
      return clean;
    }
  };

  const guardarTarjeta = async () => {
    const cleanCodigo = codigo.trim();
    const cleanNombre = nombre.trim();
    const cleanNotas = notas.trim();

    if (!cleanCodigo && !imagenFrente && !imagenReverso) {
      setError("Agrega al menos el número/código de la tarjeta o una foto del frente/reverso.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const [urlFrente, urlReverso] = await Promise.all([
        resolverUrlImagenTarjeta(imagenFrente, "frente"),
        resolverUrlImagenTarjeta(imagenReverso, "reverso"),
      ]);

      const reglasFinal = normalizarReglasPuntos({
        ...reglasPuntos,
        beneficios: beneficiosTexto
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean),
        normas: normasTexto
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean),
      });

      const saldoNum = Math.max(0, Number(saldoEditar) || 0);
      const puntosFinal = {
        saldo: saldoNum,
        historial: estadoPuntos.historial || [],
      };

      const tarjetaPayload = {
        nombre: cleanNombre || `Tarjeta ${entidad.name || "de afiliado"}`,
        codigo: cleanCodigo,
        formatoCodigo: cleanCodigo ? formatoCodigo : "NINGUNO",
        imagenFrente: urlFrente,
        imagenReverso: urlReverso,
        notas: cleanNotas,
        reglasPuntos: reglasFinal,
        puntos: puntosFinal,
        updatedAt: new Date().toISOString(),
      };

      if (entidad.docId) {
        await updateEntidad(entidad.docId, { tarjetaAfiliado: tarjetaPayload });
      }
      setImagenFrente(urlFrente);
      setImagenReverso(urlReverso);
      setReglasPuntos(reglasFinal);
      setEstadoPuntos(puntosFinal);
      onSaved?.(tarjetaPayload);

      if (urlFrente || urlReverso) {
        setVistaPrincipal("tarjeta");
        setIsFlipped(!urlFrente && Boolean(urlReverso));
      } else if (cleanCodigo && tarjetaPayload.formatoCodigo !== "NINGUNO") {
        setVistaPrincipal("codigo");
      }
      setModo("ver");
    } catch (err) {
      setError(err?.message || "No se pudo guardar la tarjeta. Intenta nuevamente.");
    } finally {
      setSaving(false);
    }
  };

  const registrarMovimientoPuntos = async () => {
    setErrorPuntos("");
    const ahora = new Date().toISOString();

    let delta = 0;
    let montoCompra = 0;
    let tipo = "acumulacion";

    if (accionPuntos === "sumar") {
      montoCompra = Math.max(0, Number(montoCompraInput) || 0);
      const ptsCalc = montoCompra > 0 ? calcularPuntosCompra(montoCompra, reglasPuntos) : 0;
      const ptsDirecto = Math.max(0, Number(puntosManualInput) || 0);
      delta = ptsDirecto > 0 ? ptsDirecto : ptsCalc;
      if (delta <= 0) {
        setErrorPuntos(
          montoCompra > 0
            ? `El monto debe ser al menos ${formatMoneyRD(reglasPuntos.montoPorPunto)} para generar puntos.`
            : "Ingresa el monto de compra o la cantidad de puntos a sumar."
        );
        return;
      }
    } else if (accionPuntos === "canjear") {
      tipo = "redencion";
      const ptsCanje = Math.max(0, Number(puntosManualInput) || 0);
      if (ptsCanje <= 0) {
        setErrorPuntos("Indica cuántos puntos deseas canjear.");
        return;
      }
      if (reglasPuntos.minimoRedencion > 0 && ptsCanje < reglasPuntos.minimoRedencion) {
        setErrorPuntos(`El mínimo para redimir es de ${reglasPuntos.minimoRedencion} puntos.`);
        return;
      }
      if (ptsCanje > estadoPuntos.saldo) {
        setErrorPuntos(`Solo tienes ${estadoPuntos.saldo} puntos disponibles.`);
        return;
      }
      delta = -ptsCanje;
    }

    const nuevoSaldo = Math.max(0, Math.round((estadoPuntos.saldo + delta) * 100) / 100);
    const nuevaEntrada = {
      id: `${Date.now()}`,
      fecha: ahora,
      tipo,
      puntos: Math.abs(delta),
      montoCompra: montoCompra || 0,
      equivalentePesos: calcularEquivalenciaPesos(Math.abs(delta), reglasPuntos),
      nota:
        notaPuntosInput.trim() ||
        (tipo === "redencion"
          ? "Redención en caja"
          : montoCompra > 0
            ? `Compra de ${formatMoneyRD(montoCompra)}`
            : "Puntos agregados"),
    };

    const nuevoEstadoPuntos = {
      saldo: nuevoSaldo,
      historial: [nuevaEntrada, ...(estadoPuntos.historial || [])].slice(0, 60),
    };

    setGuardandoPuntos(true);
    try {
      const tarjetaActualizada = {
        ...(entidad.tarjetaAfiliado || {}),
        nombre: nombreMostrar,
        codigo: codigo.trim(),
        formatoCodigo: codigo.trim() ? formatoCodigo : "NINGUNO",
        imagenFrente,
        imagenReverso,
        notas: notas.trim(),
        reglasPuntos,
        puntos: nuevoEstadoPuntos,
        updatedAt: ahora,
      };
      if (entidad.docId) {
        await updateEntidad(entidad.docId, { tarjetaAfiliado: tarjetaActualizada });
      }
      setEstadoPuntos(nuevoEstadoPuntos);
      setSaldoEditar(String(nuevoSaldo));
      setAccionPuntos(null);
      setMontoCompraInput("");
      setPuntosManualInput("");
      setNotaPuntosInput("");
      onSaved?.(tarjetaActualizada);
    } catch (err) {
      setErrorPuntos(err?.message || "No se pudo actualizar el saldo de puntos.");
    } finally {
      setGuardandoPuntos(false);
    }
  };

  const quitarTarjeta = async () => {
    const ok = await confirm(`¿Quitar la tarjeta de afiliado asociada a ${entidad.name}?`, {
      confirmLabel: "Quitar",
      danger: true,
    });
    if (!ok) return;
    setSaving(true);
    try {
      if (entidad.docId) {
        await updateEntidad(entidad.docId, { tarjetaAfiliado: null });
      }
      onSaved?.(null);
      onClose?.();
    } catch (err) {
      setError(err?.message || "No se pudo quitar la tarjeta.");
    } finally {
      setSaving(false);
    }
  };

  const copiarCodigo = async (e) => {
    e?.stopPropagation?.();
    const clean = codigo.trim();
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      // noop
    }
  };

  const cropModalImageUrl =
    cropModalLado === "frente"
      ? originalFrente || imagenFrente
      : cropModalLado === "reverso"
        ? originalReverso || imagenReverso
        : "";

  const puntosPreviewCompra =
    Number(montoCompraInput) > 0 ? calcularPuntosCompra(montoCompraInput, reglasPuntos) : 0;

  const progresoCanje =
    reglasPuntos.minimoRedencion > 0
      ? Math.min(100, Math.round((estadoPuntos.saldo / reglasPuntos.minimoRedencion) * 100))
      : 100;
  const puedeCanjear =
    reglasPuntos.minimoRedencion <= 0 || estadoPuntos.saldo >= reglasPuntos.minimoRedencion;

  const content = (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1100,
        background: modo === "ver" ? "rgba(10, 14, 22, 0.84)" : "rgba(10, 14, 22, 0.65)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 14,
        overflowY: "auto",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: modo === "ver" ? 440 : 560,
          maxHeight: "92dvh",
          overflowY: "auto",
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: 18,
          boxShadow: "0 20px 60px rgba(0,0,0,0.4)",
          padding: modo === "ver" ? 16 : 18,
        }}
      >
        {/* Cabecera */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <EntidadLogoBadge entidad={entidad} size={34} borderColor="var(--line)" />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 15.5,
                  fontWeight: 700,
                  color: "var(--ink)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {modo === "ver" ? nombreMostrar : `Configurar tarjeta · ${entidad.name}`}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                {modo === "ver" ? entidad.name : "Fotos, código y reglas de puntos"}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            {modo === "ver" && (
              <button
                type="button"
                onClick={() => setModo("editar")}
                title="Editar tarjeta y reglas de puntos"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "6px 10px",
                  fontSize: 12,
                  fontWeight: 600,
                  borderRadius: 9,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  cursor: "pointer",
                }}
              >
                <Pencil size={13} /> Editar
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 32,
                height: 32,
                borderRadius: 9,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                color: "var(--ink-soft)",
                cursor: "pointer",
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {modo === "ver" ? (
          <div>
            {checkoutFlow && (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 10px",
                  borderRadius: 99,
                  background: "var(--blue-bg)",
                  color: "var(--blue)",
                  fontSize: 11.5,
                  fontWeight: 600,
                  marginBottom: 10,
                }}
              >
                <span>Paso 1 de 2 · Muestra tu tarjeta en caja</span>
              </div>
            )}

            {/* Selector rápido de vista: Frente / Reverso / Código */}
            {(tieneFrente || tieneReverso || tieneCodigoDigital) && (
              <div
                style={{
                  display: "flex",
                  gap: 5,
                  padding: 4,
                  background: "var(--paper)",
                  border: "1px solid var(--line)",
                  borderRadius: 11,
                  marginBottom: 12,
                }}
              >
                <button
                  type="button"
                  onClick={() => dispararRotacion(false)}
                  style={{
                    flex: 1,
                    padding: "7px 8px",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 8,
                    border: "none",
                    background:
                      vistaPrincipal === "tarjeta" && !isFlipped ? "var(--ink)" : "transparent",
                    color:
                      vistaPrincipal === "tarjeta" && !isFlipped
                        ? "var(--paper)"
                        : "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  Frente
                </button>
                <button
                  type="button"
                  onClick={() => dispararRotacion(true)}
                  style={{
                    flex: 1,
                    padding: "7px 8px",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 8,
                    border: "none",
                    background:
                      vistaPrincipal === "tarjeta" && isFlipped ? "var(--ink)" : "transparent",
                    color:
                      vistaPrincipal === "tarjeta" && isFlipped
                        ? "var(--paper)"
                        : "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  Reverso
                </button>
                {tieneCodigoDigital && (
                  <button
                    type="button"
                    onClick={() => setVistaPrincipal("codigo")}
                    style={{
                      flex: 1,
                      padding: "7px 8px",
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 8,
                      border: "none",
                      background: vistaPrincipal === "codigo" ? "var(--ink)" : "transparent",
                      color: vistaPrincipal === "codigo" ? "var(--paper)" : "var(--ink-soft)",
                      cursor: "pointer",
                    }}
                  >
                    Código
                  </button>
                )}
              </div>
            )}

            {vistaPrincipal === "codigo" && tieneCodigoDigital ? (
              <div
                style={{
                  background: "#ffffff",
                  color: "#111111",
                  borderRadius: 16,
                  padding: "18px 16px",
                  border: "1px solid rgba(0,0,0,0.08)",
                  boxShadow: "0 10px 26px rgba(0,0,0,0.16)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <CodigoDigitalPreview codigo={codigo} formato={formatoCodigo} />
                <div
                  className="despensa-mono"
                  style={{
                    fontSize: 20,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    color: "#111111",
                    textAlign: "center",
                    wordBreak: "break-all",
                  }}
                >
                  {formatearCodigoLegible(codigo)}
                </div>
                <button
                  type="button"
                  onClick={copiarCodigo}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 99,
                    border: "1px solid #e2e8f0",
                    background: copiado ? "#dcfce7" : "#f8fafc",
                    color: copiado ? "#15803d" : "#334155",
                    cursor: "pointer",
                  }}
                >
                  {copiado ? <Check size={13} /> : <Copy size={13} />}
                  {copiado ? "Número copiado" : "Copiar número"}
                </button>
              </div>
            ) : (
              /* Tarjeta interactiva con efecto rotatorio 3D al hacer tap */
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                <div
                  className={`despensa-loyalty-tap-hint${isFlipped ? " is-flipped" : ""}`}
                >
                  <RotateCw size={12} />
                  <span>Haz tap en la tarjeta para rotar</span>
                </div>

                <div className="despensa-loyalty-flip-scene">
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={
                      isFlipped
                        ? "Reverso de la tarjeta. Toca para rotar al frente"
                        : "Frente de la tarjeta. Toca para rotar al reverso"
                    }
                    onClick={() => dispararRotacion()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        dispararRotacion();
                      }
                    }}
                    className={`despensa-loyalty-flip-card${isFlipped ? " is-flipped" : ""}${isRotating ? " is-rotating" : ""}`}
                  >
                    {/* CARA FRONTAL */}
                    <div className="despensa-loyalty-flip-face despensa-loyalty-flip-face--front">
                      {tieneFrente ? (
                        <img
                          src={imagenFrente}
                          alt={`Frente de ${nombreMostrar}`}
                          className="despensa-loyalty-flip-img"
                          draggable={false}
                        />
                      ) : (
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            padding: 20,
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                            background:
                              "linear-gradient(135deg, #ffffff 0%, #f8fafc 65%, #fef3c7 100%)",
                            color: "#0f172a",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <EntidadLogoBadge entidad={entidad} size={36} borderColor="#e2e8f0" />
                            <div>
                              <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: "-0.01em" }}>
                                {nombreMostrar}
                              </div>
                              <div style={{ fontSize: 11.5, color: "#64748b" }}>{entidad.name}</div>
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: 11, color: "#64748b", marginBottom: 2 }}>
                              N° Tarjeta
                            </div>
                            <div
                              className="despensa-mono"
                              style={{ fontSize: 19, fontWeight: 700, letterSpacing: "0.06em" }}
                            >
                              {codigo.trim() ? formatearCodigoLegible(codigo) : "Membresía activa"}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* CARA POSTERIOR (Reverso / Código de barras) */}
                    <div className="despensa-loyalty-flip-face despensa-loyalty-flip-face--back">
                      {tieneReverso ? (
                        <img
                          src={imagenReverso}
                          alt={`Reverso de ${nombreMostrar}`}
                          className="despensa-loyalty-flip-img"
                          draggable={false}
                        />
                      ) : tieneCodigoDigital ? (
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            padding: "14px 16px",
                            background: "#ffffff",
                            color: "#111111",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 8,
                          }}
                        >
                          <CodigoDigitalPreview codigo={codigo} formato={formatoCodigo} compacto />
                          <div
                            className="despensa-mono"
                            style={{
                              fontSize: 15.5,
                              fontWeight: 700,
                              letterSpacing: "0.08em",
                              color: "#111111",
                            }}
                          >
                            {formatearCodigoLegible(codigo)}
                          </div>
                        </div>
                      ) : (
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            padding: 20,
                            background: "#f8fafc",
                            color: "#0f172a",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                          }}
                        >
                          <div style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>
                            {nombreMostrar} · {entidad.name}
                          </div>
                          <div style={{ fontSize: 12.5, color: "#334155", lineHeight: 1.45 }}>
                            {notas.trim() ||
                              (reglasPuntos.habilitado
                                ? `Acumula ${reglasPuntos.puntosPorMonto} pt por cada ${formatMoneyRD(reglasPuntos.montoPorPunto)} (${pctRetorno}%).`
                                : "Agrega una foto del reverso o el código en Editar.")}
                          </div>
                          {codigo.trim() && (
                            <div
                              className="despensa-mono"
                              style={{ fontSize: 15, fontWeight: 700, letterSpacing: "0.06em" }}
                            >
                              {formatearCodigoLegible(codigo)}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Número rápido y copiar debajo de la tarjeta */}
                {codigo.trim() && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      marginTop: 11,
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      className="despensa-mono"
                      style={{
                        fontSize: 14,
                        fontWeight: 700,
                        letterSpacing: "0.06em",
                        color: "var(--ink)",
                      }}
                    >
                      {formatearCodigoLegible(codigo)}
                    </span>
                    <button
                      type="button"
                      onClick={copiarCodigo}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "4px 9px",
                        fontSize: 11,
                        fontWeight: 600,
                        borderRadius: 99,
                        border: "1px solid var(--line)",
                        background: copiado ? "var(--sage-bg)" : "var(--paper)",
                        color: copiado ? "var(--sage)" : "var(--ink-soft)",
                        cursor: "pointer",
                      }}
                    >
                      {copiado ? <Check size={11} /> : <Copy size={11} />}
                      {copiado ? "Copiado" : "Copiar"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Tarjeta de Puntos Acumulados + Historial + Reglas (estilo Bravísima) */}
            {reglasPuntos.habilitado ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
                <div
                  style={{
                    background: "var(--paper)",
                    border: "1px solid var(--line)",
                    borderRadius: 14,
                    padding: "14px 14px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          background: "var(--amber-bg)",
                          color: "var(--amber)",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <Award size={22} />
                      </div>
                      <div>
                        <div
                          className="despensa-mono"
                          style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.05, color: "var(--ink)" }}
                        >
                          {estadoPuntos.saldo.toLocaleString("es")}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 2 }}>
                          Puntos acumulados ·{" "}
                          <strong style={{ color: "var(--ink)" }}>
                            {formatMoneyRD(calcularEquivalenciaPesos(estadoPuntos.saldo, reglasPuntos))}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <div
                        style={{
                          display: "inline-block",
                          padding: "3px 8px",
                          borderRadius: 8,
                          background: "var(--sage-bg)",
                          color: "var(--sage)",
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      >
                        {pctRetorno}% retorno
                      </div>
                      {reglasPuntos.vencimientoTexto && (
                        <div style={{ fontSize: 10, color: "var(--ink-soft)", marginTop: 4 }}>
                          Vence: {reglasPuntos.vencimientoDia}/{reglasPuntos.vencimientoMes || "03"}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Barra de progreso hacia el mínimo de redención */}
                  {reglasPuntos.minimoRedencion > 0 && (
                    <div style={{ marginTop: 11 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 11,
                          color: puedeCanjear ? "var(--sage)" : "var(--ink-soft)",
                          fontWeight: puedeCanjear ? 600 : 500,
                          marginBottom: 4,
                        }}
                      >
                        <span>
                          {puedeCanjear
                            ? "¡Tienes puntos listos para canjear en caja!"
                            : `Te faltan ${Math.max(0, reglasPuntos.minimoRedencion - estadoPuntos.saldo)} pts para poder canjear`}
                        </span>
                        <span className="despensa-mono">
                          {estadoPuntos.saldo}/{reglasPuntos.minimoRedencion}
                        </span>
                      </div>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 99,
                          background: "var(--line)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${progresoCanje}%`,
                            height: "100%",
                            borderRadius: 99,
                            background: puedeCanjear ? "var(--sage)" : "var(--amber)",
                            transition: "width 0.3s ease",
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Acciones rápidas: Sumar compra / Canjear */}
                  {!checkoutFlow && (
                    <div style={{ display: "flex", gap: 6, marginTop: 11 }}>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorPuntos("");
                          setAccionPuntos(accionPuntos === "sumar" ? null : "sumar");
                        }}
                        style={{
                          flex: 1,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 5,
                          padding: "7px 10px",
                          fontSize: 12,
                          fontWeight: 600,
                          borderRadius: 9,
                          border:
                            accionPuntos === "sumar"
                              ? "1px solid var(--sage)"
                              : "1px solid var(--line)",
                          background: accionPuntos === "sumar" ? "var(--sage-bg)" : "var(--card)",
                          color: accionPuntos === "sumar" ? "var(--sage)" : "var(--ink)",
                          cursor: "pointer",
                        }}
                      >
                        <Plus size={13} /> Sumar puntos
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorPuntos("");
                          setAccionPuntos(accionPuntos === "canjear" ? null : "canjear");
                        }}
                        style={{
                          flex: 1,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 5,
                          padding: "7px 10px",
                          fontSize: 12,
                          fontWeight: 600,
                          borderRadius: 9,
                          border:
                            accionPuntos === "canjear"
                              ? "1px solid var(--amber)"
                              : "1px solid var(--line)",
                          background: accionPuntos === "canjear" ? "var(--amber-bg)" : "var(--card)",
                          color: accionPuntos === "canjear" ? "var(--amber)" : "var(--ink)",
                          cursor: "pointer",
                        }}
                      >
                        <Gift size={13} /> Canjear
                      </button>
                    </div>
                  )}

                  {/* Mini formulario inline para sumar o canjear puntos */}
                  {accionPuntos && (
                    <div
                      style={{
                        marginTop: 10,
                        paddingTop: 10,
                        borderTop: "1px dashed var(--line)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      {accionPuntos === "sumar" ? (
                        <>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                            <div>
                              <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
                                Monto compra (RD$)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                placeholder="Ej. 2500"
                                value={montoCompraInput}
                                onChange={(e) => {
                                  setMontoCompraInput(e.target.value);
                                  if (e.target.value) setPuntosManualInput("");
                                }}
                                style={{
                                  width: "100%",
                                  padding: "7px 9px",
                                  borderRadius: 8,
                                  border: "1px solid var(--line)",
                                  background: "var(--card)",
                                  color: "var(--ink)",
                                  fontSize: 13,
                                }}
                              />
                            </div>
                            <div>
                              <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
                                O puntos directos
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                placeholder={puntosPreviewCompra > 0 ? `+${puntosPreviewCompra} pts` : "Ej. 25"}
                                value={puntosManualInput}
                                onChange={(e) => setPuntosManualInput(e.target.value)}
                                style={{
                                  width: "100%",
                                  padding: "7px 9px",
                                  borderRadius: 8,
                                  border: "1px solid var(--line)",
                                  background: "var(--card)",
                                  color: "var(--ink)",
                                  fontSize: 13,
                                }}
                              />
                            </div>
                          </div>
                          {puntosPreviewCompra > 0 && !puntosManualInput && (
                            <div style={{ fontSize: 11.5, color: "var(--sage)", fontWeight: 600 }}>
                              Genera +{puntosPreviewCompra} puntos ({formatMoneyRD(calcularEquivalenciaPesos(puntosPreviewCompra, reglasPuntos))})
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <div>
                            <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
                              Puntos a canjear (mín. {reglasPuntos.minimoRedencion || 1})
                            </label>
                            <input
                              type="number"
                              min={reglasPuntos.minimoRedencion || 1}
                              max={estadoPuntos.saldo}
                              placeholder={`Ej. ${Math.max(reglasPuntos.minimoRedencion || 100, Math.min(estadoPuntos.saldo, 100))}`}
                              value={puntosManualInput}
                              onChange={(e) => setPuntosManualInput(e.target.value)}
                              style={{
                                width: "100%",
                                padding: "7px 9px",
                                borderRadius: 8,
                                border: "1px solid var(--line)",
                                background: "var(--card)",
                                color: "var(--ink)",
                                fontSize: 13,
                              }}
                            />
                          </div>
                          {reglasPuntos.requiereTitularYCedula && (
                            <div
                              style={{
                                display: "flex",
                                alignItems: "flex-start",
                                gap: 6,
                                fontSize: 11,
                                color: "var(--ink-soft)",
                                lineHeight: 1.35,
                              }}
                            >
                              <AlertCircle size={13} style={{ flexShrink: 0, marginTop: 1, color: "var(--amber)" }} />
                              <span>
                                Recuerda presentar tu cédula como titular y firmar el voucher en caja.
                              </span>
                            </div>
                          )}
                        </>
                      )}

                      <input
                        placeholder="Nota opcional (ej. Compra semanal)"
                        value={notaPuntosInput}
                        onChange={(e) => setNotaPuntosInput(e.target.value)}
                        style={{
                          width: "100%",
                          padding: "7px 9px",
                          borderRadius: 8,
                          border: "1px solid var(--line)",
                          background: "var(--card)",
                          color: "var(--ink)",
                          fontSize: 12.5,
                        }}
                      />

                      {errorPuntos && (
                        <div style={{ fontSize: 11.5, color: "var(--stamp)", fontWeight: 500 }}>
                          {errorPuntos}
                        </div>
                      )}

                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          disabled={guardandoPuntos}
                          onClick={registrarMovimientoPuntos}
                          style={{
                            flex: 1,
                            padding: "8px 12px",
                            fontSize: 12.5,
                            fontWeight: 700,
                            borderRadius: 8,
                            border: "none",
                            background: accionPuntos === "canjear" ? "var(--amber)" : "var(--sage)",
                            color: "#ffffff",
                            cursor: guardandoPuntos ? "wait" : "pointer",
                          }}
                        >
                          {guardandoPuntos
                            ? "Guardando…"
                            : accionPuntos === "canjear"
                              ? "Confirmar canje"
                              : "Guardar puntos"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setAccionPuntos(null)}
                          style={{
                            padding: "8px 12px",
                            fontSize: 12,
                            borderRadius: 8,
                            border: "1px solid var(--line)",
                            background: "var(--card)",
                            color: "var(--ink-soft)",
                            cursor: "pointer",
                          }}
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Acordeón: Historial de puntos (acumulados y redimidos) */}
                {!checkoutFlow && (
                  <div
                    style={{
                      background: "var(--paper)",
                      border: "1px solid var(--line)",
                      borderRadius: 12,
                      overflow: "hidden",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setShowHistorialPuntos((v) => !v)}
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "11px 13px",
                        background: "transparent",
                        border: "none",
                        color: "var(--ink)",
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                        <History size={14} style={{ color: "var(--ink-soft)" }} />
                        Historial de puntos ({estadoPuntos.historial.length})
                      </span>
                      {showHistorialPuntos ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                    {showHistorialPuntos && (
                      <div
                        style={{
                          padding: "0 13px 12px",
                          borderTop: "1px solid var(--line-soft)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 7,
                          marginTop: 2,
                          paddingTop: 8,
                        }}
                      >
                        {estadoPuntos.historial.length === 0 ? (
                          <div style={{ fontSize: 12, color: "var(--ink-soft)", textAlign: "center", padding: "6px 0" }}>
                            Aún no hay movimientos de puntos registrados.
                          </div>
                        ) : (
                          estadoPuntos.historial.slice(0, 15).map((h) => {
                            const esCanje = h.tipo === "redencion";
                            return (
                              <div
                                key={h.id || `${h.fecha}-${h.puntos}`}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 8,
                                  fontSize: 12,
                                }}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div
                                    style={{
                                      fontWeight: 600,
                                      color: "var(--ink)",
                                      overflow: "hidden",
                                      textOverflow: "ellipsis",
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    {h.nota || (esCanje ? "Canje de puntos" : "Puntos acumulados")}
                                  </div>
                                  <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                                    {formatFechaCorta(h.fecha)}
                                  </div>
                                </div>
                                <span
                                  className="despensa-mono"
                                  style={{
                                    fontWeight: 700,
                                    color: esCanje ? "var(--stamp)" : "var(--sage)",
                                    flexShrink: 0,
                                  }}
                                >
                                  {esCanje ? "-" : "+"}
                                  {h.puntos} pts
                                </span>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Acordeón: Reglas y beneficios del club */}
                {!checkoutFlow && (
                  <div
                    style={{
                      background: "var(--paper)",
                      border: "1px solid var(--line)",
                      borderRadius: 12,
                      overflow: "hidden",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setShowReglasModal((v) => !v)}
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "11px 13px",
                        background: "transparent",
                        border: "none",
                        color: "var(--ink)",
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                        <BookOpen size={14} style={{ color: "var(--ink-soft)" }} />
                        Reglas y beneficios {reglasPuntos.nombrePrograma ? `· ${reglasPuntos.nombrePrograma}` : ""}
                      </span>
                      {showReglasModal ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                    {showReglasModal && (
                      <div
                        style={{
                          padding: "10px 13px 13px",
                          borderTop: "1px solid var(--line-soft)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                          fontSize: 12,
                          color: "var(--ink)",
                        }}
                      >
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                          <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "7px 9px" }}>
                            <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Acumulación</div>
                            <div style={{ fontWeight: 700 }}>
                              {reglasPuntos.puntosPorMonto} pt c/{formatMoneyRD(reglasPuntos.montoPorPunto)} ({pctRetorno}%)
                            </div>
                          </div>
                          <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "7px 9px" }}>
                            <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Equivalencia</div>
                            <div style={{ fontWeight: 700 }}>
                              1 pt = {formatMoneyRD(reglasPuntos.valorPorPunto)}
                            </div>
                          </div>
                          <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "7px 9px" }}>
                            <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Mínimo canje</div>
                            <div style={{ fontWeight: 700 }}>
                              {reglasPuntos.minimoRedencion > 0 ? `${reglasPuntos.minimoRedencion} puntos` : "Sin mínimo"}
                            </div>
                          </div>
                          <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "7px 9px" }}>
                            <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Vencimiento</div>
                            <div style={{ fontWeight: 700 }}>
                              {reglasPuntos.vencimientoTexto || "Sin vencimiento"}
                            </div>
                          </div>
                        </div>

                        {reglasPuntos.beneficios.length > 0 && (
                          <div>
                            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--sage)", marginBottom: 4 }}>
                              Beneficios
                            </div>
                            <ul style={{ margin: 0, paddingLeft: 16, display: "flex", flexDirection: "column", gap: 4, color: "var(--ink-soft)", lineHeight: 1.4 }}>
                              {reglasPuntos.beneficios.map((b, idx) => (
                                <li key={idx}>{b}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {reglasPuntos.normas.length > 0 && (
                          <div>
                            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>
                              Normas del programa
                            </div>
                            <ul style={{ margin: 0, paddingLeft: 16, display: "flex", flexDirection: "column", gap: 4, color: "var(--ink-soft)", lineHeight: 1.4 }}>
                              {reglasPuntos.normas.map((n, idx) => (
                                <li key={idx}>{n}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              !checkoutFlow && (
                <button
                  type="button"
                  onClick={() => {
                    if (esBravo) aplicarPlantillaBravisimo();
                    setModo("editar");
                  }}
                  style={{
                    width: "100%",
                    marginTop: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 7,
                    padding: "9px 12px",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 11,
                    border: "1px dashed var(--line)",
                    background: "var(--paper)",
                    color: "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  <Award size={14} style={{ color: "var(--amber)" }} />
                  <span>
                    {esBravo
                      ? "Activar reglas de puntos Club Bravísimo"
                      : "Configurar reglas para generar puntos"}
                  </span>
                </button>
              )
            )}

            {notas.trim() && (
              <div
                style={{
                  marginTop: 12,
                  padding: "9px 12px",
                  borderRadius: 10,
                  background: "var(--paper)",
                  border: "1px solid var(--line)",
                  fontSize: 12,
                  color: "var(--ink-soft)",
                  textAlign: "center",
                }}
              >
                {notas.trim()}
              </div>
            )}

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                marginTop: 12,
                fontSize: 11.5,
                color: "var(--ink-soft)",
                textAlign: "center",
              }}
            >
              <Sun size={13} />
              <span>Muestra esta pantalla en caja (sube el brillo si van a escanear el código).</span>
            </div>

            {checkoutFlow && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}>
                <button
                  type="button"
                  onClick={() => checkoutFlow.onContinuarPago?.()}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    padding: "13px 16px",
                    fontSize: 14,
                    fontWeight: 700,
                    background: "var(--sage)",
                    color: "#fff",
                    border: "none",
                    borderRadius: 11,
                    cursor: "pointer",
                    boxShadow: "0 4px 14px rgba(0,0,0,0.18)",
                  }}
                >
                  <span>Continuar al pago</span>
                  <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    checkoutFlow.onSeguirComprando ? checkoutFlow.onSeguirComprando() : onClose?.()
                  }
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 7,
                    padding: "10px 14px",
                    fontSize: 13,
                    fontWeight: 600,
                    background: "var(--paper)",
                    color: "var(--ink)",
                    border: "1px solid var(--line)",
                    borderRadius: 10,
                    cursor: "pointer",
                  }}
                >
                  <ShoppingCart size={14} />
                  <span>Seguir comprando</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          /* ── MODO EDICIÓN / CONFIGURACIÓN ── */
          <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink)", marginBottom: 4 }}>
                Nombre de la tarjeta
              </label>
              <input
                placeholder="Ej. Bravísima, Siremás, Club Nacional"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                style={{
                  width: "100%",
                  padding: "9px 11px",
                  border: "1px solid var(--line)",
                  borderRadius: 9,
                  background: "var(--paper)",
                  color: "var(--ink)",
                  fontSize: 13.5,
                }}
              />
            </div>

            {/* Carga de ambos lados de la tarjeta con detección automática de bordes */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)", marginBottom: 6 }}>
                Fotos de la tarjeta (lado y lado)
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                  gap: 10,
                }}
              >
                <CardPhotoSlot
                  label="Frente"
                  sublabel="Lado frontal de la tarjeta"
                  value={imagenFrente}
                  autoRecortado={autoCropInfo.frente}
                  processing={procesandoLado === "frente"}
                  onSelectFile={(f) => manejarImagenLado("frente", f)}
                  onAdjustCrop={() => setCropModalLado("frente")}
                  onClear={() => {
                    setImagenFrente("");
                    setOriginalFrente("");
                    setCropRectFrente(null);
                    setAutoCropInfo((p) => ({ ...p, frente: false }));
                  }}
                />
                <CardPhotoSlot
                  label="Reverso"
                  sublabel="Lado posterior / código"
                  value={imagenReverso}
                  autoRecortado={autoCropInfo.reverso}
                  processing={procesandoLado === "reverso"}
                  onSelectFile={(f) => manejarImagenLado("reverso", f)}
                  onAdjustCrop={() => setCropModalLado("reverso")}
                  onClear={() => {
                    setImagenReverso("");
                    setOriginalReverso("");
                    setCropRectReverso(null);
                    setAutoCropInfo((p) => ({ ...p, reverso: false }));
                  }}
                />
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 5 }}>
                Al subir o tomar la foto, la app detecta los bordes de la tarjeta para quitar el sobrante y lee códigos de barras o QR automáticamente. También puedes ajustar el recorte con «Recortar».
              </div>
            </div>

            {avisoDeteccion && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "8px 11px",
                  borderRadius: 9,
                  background: "var(--sage-bg)",
                  border: "1px solid var(--sage)",
                  color: "var(--sage)",
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                <Sparkles size={14} style={{ flexShrink: 0 }} />
                <span>{avisoDeteccion}</span>
              </div>
            )}

            {/* Número / código de barras o QR */}
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink)", marginBottom: 4 }}>
                Número / código de la tarjeta (opcional)
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="despensa-mono"
                  placeholder="Ej. 291000159734"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: "9px 11px",
                    border: "1px solid var(--line)",
                    borderRadius: 9,
                    background: "var(--paper)",
                    color: "var(--ink)",
                    fontSize: 13.5,
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowLiveScanner(true)}
                  title="Escanear código de barras o QR en vivo con la cámara"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "0 12px",
                    borderRadius: 9,
                    border: "1px solid var(--line)",
                    background: "var(--paper)",
                    color: "var(--ink)",
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <ScanBarcode size={15} /> Escanear
                </button>
              </div>
            </div>

            {codigo.trim() && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)", marginBottom: 5 }}>
                  Formato digital al mostrar
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                  {[
                    { id: "CODE128", label: "Código de barras" },
                    { id: "QR", label: "Código QR" },
                    { id: "NINGUNO", label: "Solo fotos" },
                  ].map((opt) => {
                    const active = (formatoCodigo === "EAN13" ? "CODE128" : formatoCodigo) === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormatoCodigo(opt.id)}
                        style={{
                          padding: "6px 11px",
                          fontSize: 12,
                          fontWeight: 600,
                          borderRadius: 8,
                          border: active ? "1px solid var(--sage)" : "1px solid var(--line)",
                          background: active ? "var(--sage-bg)" : "var(--paper)",
                          color: active ? "var(--sage)" : "var(--ink-soft)",
                          cursor: "pointer",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {formatoCodigo !== "NINGUNO" && (
                  <div style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 6, background: "#ffffff" }}>
                    <CodigoDigitalPreview codigo={codigo} formato={formatoCodigo} compacto />
                  </div>
                )}
              </div>
            )}

            {/* ── CONFIGURACIÓN DE REGLAS PARA GENERAR PUNTOS ── */}
            <div
              style={{
                border: "1px solid var(--line)",
                borderRadius: 12,
                background: "var(--paper)",
                padding: 12,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 13,
                    fontWeight: 700,
                    color: "var(--ink)",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={reglasPuntos.habilitado}
                    onChange={(e) =>
                      setReglasPuntos((prev) => ({ ...prev, habilitado: e.target.checked }))
                    }
                    style={{ width: 16, height: 16, accentColor: "var(--sage)" }}
                  />
                  <Award size={15} style={{ color: "var(--amber)" }} />
                  <span>Reglas para generar puntos</span>
                </label>

                <button
                  type="button"
                  onClick={aplicarPlantillaBravisimo}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "5px 9px",
                    fontSize: 11.5,
                    fontWeight: 600,
                    borderRadius: 8,
                    border: esBravo ? "1px solid var(--amber)" : "1px solid var(--line)",
                    background: esBravo ? "var(--amber-bg)" : "var(--card)",
                    color: esBravo ? "var(--amber)" : "var(--ink)",
                    cursor: "pointer",
                  }}
                >
                  <Sparkles size={12} /> Plantilla Club Bravísimo
                </button>
              </div>

              {reglasPuntos.habilitado && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 3 }}>
                        Nombre del programa
                      </label>
                      <input
                        placeholder="Ej. Club Bravísimo"
                        value={reglasPuntos.nombrePrograma}
                        onChange={(e) =>
                          setReglasPuntos((p) => ({ ...p, nombrePrograma: e.target.value }))
                        }
                        style={{
                          width: "100%",
                          padding: "7px 9px",
                          borderRadius: 8,
                          border: "1px solid var(--line)",
                          background: "var(--card)",
                          color: "var(--ink)",
                          fontSize: 12.5,
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 3 }}>
                        Saldo actual de puntos
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="Ej. 36"
                        value={saldoEditar}
                        onChange={(e) => setSaldoEditar(e.target.value)}
                        style={{
                          width: "100%",
                          padding: "7px 9px",
                          borderRadius: 8,
                          border: "1px solid var(--line)",
                          background: "var(--card)",
                          color: "var(--ink)",
                          fontSize: 12.5,
                        }}
                      />
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 3 }}>
                        Cada (RD$)
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="any"
                        value={reglasPuntos.montoPorPunto}
                        onChange={(e) =>
                          setReglasPuntos((p) => ({ ...p, montoPorPunto: Number(e.target.value) || 0 }))
                        }
                        style={{
                          width: "100%",
                          padding: "7px 9px",
                          borderRadius: 8,
                          border: "1px solid var(--line)",
                          background: "var(--card)",
                          color: "var(--ink)",
                          fontSize: 12.5,
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 3 }}>
                        Genera (pts)
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        value={reglasPuntos.puntosPorMonto}
                        onChange={(e) =>
                          setReglasPuntos((p) => ({ ...p, puntosPorMonto: Number(e.target.value) || 0 }))
                        }
                        style={{
                          width: "100%",
                          padding: "7px 9px",
                          borderRadius: 8,
                          border: "1px solid var(--line)",
                          background: "var(--card)",
                          color: "var(--ink)",
                          fontSize: 12.5,
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 3 }}>
                        1 pt = (RD$)
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        value={reglasPuntos.valorPorPunto}
                        onChange={(e) =>
                          setReglasPuntos((p) => ({ ...p, valorPorPunto: Number(e.target.value) || 0 }))
                        }
                        style={{
                          width: "100%",
                          padding: "7px 9px",
                          borderRadius: 8,
                          border: "1px solid var(--line)",
                          background: "var(--card)",
                          color: "var(--ink)",
                          fontSize: 12.5,
                        }}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 11.5,
                      color: "var(--sage)",
                      fontWeight: 600,
                    }}
                  >
                    <CheckCircle2 size={13} />
                    <span>
                      Equivalencia configurada: {pctRetorno}% de retorno ({reglasPuntos.puntosPorMonto} pt por cada {formatMoneyRD(reglasPuntos.montoPorPunto)})
                    </span>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 3 }}>
                        Mínimo para canjear (pts)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={reglasPuntos.minimoRedencion}
                        onChange={(e) =>
                          setReglasPuntos((p) => ({ ...p, minimoRedencion: Number(e.target.value) || 0 }))
                        }
                        style={{
                          width: "100%",
                          padding: "7px 9px",
                          borderRadius: 8,
                          border: "1px solid var(--line)",
                          background: "var(--card)",
                          color: "var(--ink)",
                          fontSize: 12.5,
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 3 }}>
                        Vencimiento de puntos
                      </label>
                      <input
                        placeholder="Ej. 31 de marzo del año siguiente"
                        value={reglasPuntos.vencimientoTexto}
                        onChange={(e) =>
                          setReglasPuntos((p) => ({ ...p, vencimientoTexto: e.target.value }))
                        }
                        style={{
                          width: "100%",
                          padding: "7px 9px",
                          borderRadius: 8,
                          border: "1px solid var(--line)",
                          background: "var(--card)",
                          color: "var(--ink)",
                          fontSize: 12.5,
                        }}
                      />
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 3 }}>
                        Duplicado por pérdida (pts)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={reglasPuntos.costoDuplicadoPuntos}
                        onChange={(e) =>
                          setReglasPuntos((p) => ({
                            ...p,
                            costoDuplicadoPuntos: Number(e.target.value) || 0,
                          }))
                        }
                        style={{
                          width: "100%",
                          padding: "7px 9px",
                          borderRadius: 8,
                          border: "1px solid var(--line)",
                          background: "var(--card)",
                          color: "var(--ink)",
                          fontSize: 12.5,
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 3 }}>
                        Plazo reclamación (días)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={reglasPuntos.plazoReclamacionDias}
                        onChange={(e) =>
                          setReglasPuntos((p) => ({
                            ...p,
                            plazoReclamacionDias: Number(e.target.value) || 0,
                          }))
                        }
                        style={{
                          width: "100%",
                          padding: "7px 9px",
                          borderRadius: 8,
                          border: "1px solid var(--line)",
                          background: "var(--card)",
                          color: "var(--ink)",
                          fontSize: 12.5,
                        }}
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, color: "var(--ink)" }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={reglasPuntos.requiereTitularYCedula}
                        onChange={(e) =>
                          setReglasPuntos((p) => ({ ...p, requiereTitularYCedula: e.target.checked }))
                        }
                        style={{ accentColor: "var(--sage)" }}
                      />
                      <span>Para canjear: titular presente, cédula y firma de voucher en caja</span>
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={reglasPuntos.excluyeBonos}
                        onChange={(e) =>
                          setReglasPuntos((p) => ({ ...p, excluyeBonos: e.target.checked }))
                        }
                        style={{ accentColor: "var(--sage)" }}
                      />
                      <span>No acumula al comprar bonos (solo al pagar compras con bonos)</span>
                    </label>
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 3 }}>
                      Beneficios (uno por línea)
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Ej. Acumulas el 1% del valor de tu compra en puntos..."
                      value={beneficiosTexto}
                      onChange={(e) => setBeneficiosTexto(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "7px 9px",
                        borderRadius: 8,
                        border: "1px solid var(--line)",
                        background: "var(--card)",
                        color: "var(--ink)",
                        fontSize: 12,
                        resize: "vertical",
                        lineHeight: 1.4,
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 3 }}>
                      Normas y condiciones (una por línea)
                    </label>
                    <textarea
                      rows={4}
                      placeholder="Ej. Siempre presentar tarjeta, vencimiento 31 de marzo..."
                      value={normasTexto}
                      onChange={(e) => setNormasTexto(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "7px 9px",
                        borderRadius: 8,
                        border: "1px solid var(--line)",
                        background: "var(--card)",
                        color: "var(--ink)",
                        fontSize: 12,
                        resize: "vertical",
                        lineHeight: 1.4,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink)", marginBottom: 4 }}>
                Nota opcional (ej. titular o cédula)
              </label>
              <input
                placeholder="Ej. Titular: Juan Pérez · Cédula 001-..."
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px 11px",
                  border: "1px solid var(--line)",
                  borderRadius: 9,
                  background: "var(--paper)",
                  color: "var(--ink)",
                  fontSize: 13,
                }}
              />
            </div>

            {error && (
              <div style={{ fontSize: 12, color: "var(--stamp)", fontWeight: 500 }}>{error}</div>
            )}

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
                marginTop: 4,
              }}
            >
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  disabled={saving || Boolean(procesandoLado)}
                  onClick={guardarTarjeta}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "9px 16px",
                    fontSize: 13,
                    fontWeight: 600,
                    background: "var(--sage)",
                    color: "#fff",
                    border: "none",
                    borderRadius: 9,
                    cursor: saving ? "wait" : "pointer",
                  }}
                >
                  <Check size={15} /> {saving ? "Guardando…" : "Guardar tarjeta"}
                </button>
                <button
                  type="button"
                  onClick={() => (tieneTarjeta ? setModo("ver") : onClose?.())}
                  style={{
                    padding: "9px 14px",
                    fontSize: 13,
                    fontWeight: 500,
                    background: "var(--paper)",
                    color: "var(--ink-soft)",
                    border: "1px solid var(--line)",
                    borderRadius: 9,
                    cursor: "pointer",
                  }}
                >
                  Cancelar
                </button>
              </div>

              {tieneTarjeta && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={quitarTarjeta}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "8px 11px",
                    fontSize: 12,
                    fontWeight: 600,
                    background: "transparent",
                    color: "var(--stamp)",
                    border: "1px solid var(--line)",
                    borderRadius: 9,
                    cursor: "pointer",
                  }}
                >
                  <Trash2 size={13} /> Quitar
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {showLiveScanner && (
        <BarcodeScanner
          hint="Apunta la cámara al código de barras o QR de tu tarjeta de afiliado…"
          zIndex={1300}
          onDetected={handleLiveDetected}
          onClose={() => setShowLiveScanner(false)}
        />
      )}

      {cropModalLado && cropModalImageUrl && (
        <CardCropModal
          imageUrl={cropModalImageUrl}
          initialRect={cropModalLado === "frente" ? cropRectFrente : cropRectReverso}
          ladoLabel={cropModalLado === "frente" ? "Frente" : "Reverso"}
          onClose={() => setCropModalLado(null)}
          onApply={(croppedUrl, nextRect) => {
            if (cropModalLado === "frente") {
              setImagenFrente(croppedUrl);
              setCropRectFrente(nextRect);
            } else {
              setImagenReverso(croppedUrl);
              setCropRectReverso(nextRect);
            }
            setAutoCropInfo((p) => ({ ...p, [cropModalLado]: true }));
            setCropModalLado(null);
          }}
        />
      )}
    </div>
  );

  return createPortal(content, document.body);
}
