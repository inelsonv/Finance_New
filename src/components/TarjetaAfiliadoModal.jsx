import React, { useEffect, useRef, useState } from "react";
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
} from "lucide-react";
import { updateEntidad, uploadTarjetaAfiliadoImage } from "../lib/db";
import { confirm } from "../lib/confirm";
import {
  comprimirImagenTarjeta,
  detectarCodigoEnImagen,
  formatearCodigoLegible,
  normalizarFormatoCodigo,
  tieneTarjetaAfiliado,
} from "../lib/tarjetaAfiliado";
import EntidadLogoBadge from "./EntidadLogoBadge.jsx";
import BarcodeScanner from "./BarcodeScanner.jsx";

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
        width: compacto ? 160 : 240,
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
          width: compacto ? 1.8 : 2.3,
          height: compacto ? 56 : 86,
          displayValue: false,
          margin: compacto ? 8 : 14,
        });
      } catch {
        try {
          JsBarcode(svgRef.current, clean, {
            format: "CODE128",
            lineColor: "#111111",
            background: "#ffffff",
            width: compacto ? 1.8 : 2.3,
            height: compacto ? 56 : 86,
            displayValue: false,
            margin: compacto ? 8 : 14,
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
          borderRadius: 12,
          padding: compacto ? 8 : 12,
        }}
      >
        {qrUrl && (
          <img
            src={qrUrl}
            alt="Código QR de tarjeta"
            style={{ width: compacto ? 140 : 210, height: compacto ? 140 : 210, display: "block" }}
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
        borderRadius: 12,
        padding: compacto ? "6px 8px" : "10px 8px",
        overflow: "hidden",
      }}
    >
      <svg ref={svgRef} style={{ maxWidth: "100%", height: "auto", display: "block" }} />
    </div>
  );
}

function CardPhotoSlot({
  label,
  sublabel,
  value,
  processing,
  onSelectFile,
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
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>{label}</div>
          <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>{sublabel}</div>
        </div>
        {value && (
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
        )}
      </div>

      <div
        style={{
          aspectRatio: "1.586 / 1",
          width: "100%",
          borderRadius: 9,
          border: value ? "1px solid var(--line)" : "1.5px dashed var(--line)",
          background: value ? "#ffffff" : "var(--card)",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        {value ? (
          <img
            src={value}
            alt={label}
            style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
          />
        ) : (
          <div style={{ textAlign: "center", padding: 10, color: "var(--ink-soft)", fontSize: 11.5 }}>
            <CreditCard size={22} style={{ opacity: 0.45, marginBottom: 4 }} />
            <div>{processing ? "Procesando imagen…" : "Sin foto cargada"}</div>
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

  const [procesandoLado, setProcesandoLado] = useState(null); // "frente" | "reverso" | null
  const [avisoDeteccion, setAvisoDeteccion] = useState("");
  const [showLiveScanner, setShowLiveScanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState(false);

  // Vista activa en modo "ver": "codigo" | "frente" | "reverso"
  const [vistaVer, setVistaVer] = useState(() => {
    const tieneCod = Boolean(String(inicial.codigo || "").trim()) && inicial.formatoCodigo !== "NINGUNO";
    if (tieneCod) return "codigo";
    if (inicial.imagenFrente) return "frente";
    if (inicial.imagenReverso) return "reverso";
    return "codigo";
  });

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !showLiveScanner) onClose?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, showLiveScanner]);

  if (!entidad || typeof document === "undefined") return null;

  const nombreMostrar = nombre.trim() || `Tarjeta ${entidad.name || "de afiliado"}`;
  const tieneCodigoDigital = Boolean(codigo.trim()) && formatoCodigo !== "NINGUNO";
  const tieneFrente = Boolean(imagenFrente);
  const tieneReverso = Boolean(imagenReverso);

  const manejarImagenLado = async (lado, file) => {
    setError("");
    setAvisoDeteccion("");
    setProcesandoLado(lado);
    try {
      const { dataUrl, originalUrl } = await comprimirImagenTarjeta(file);
      if (lado === "frente") setImagenFrente(dataUrl);
      else setImagenReverso(dataUrl);

      // Intentar detectar código de barras o QR automáticamente desde la foto original
      const detectado = (await detectarCodigoEnImagen(originalUrl)) || (await detectarCodigoEnImagen(dataUrl));
      if (detectado?.codigo) {
        setCodigo(detectado.codigo);
        setFormatoCodigo(detectado.formatoCodigo || "CODE128");
        setAvisoDeteccion(
          `Código detectado automáticamente desde el ${lado === "frente" ? "frente" : "reverso"}: ${detectado.codigo}`
        );
      }
    } catch (err) {
      setError(err?.message || "No se pudo procesar la imagen.");
    } finally {
      setProcesandoLado(null);
    }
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

      const tarjetaPayload = {
        nombre: cleanNombre || `Tarjeta ${entidad.name || "de afiliado"}`,
        codigo: cleanCodigo,
        formatoCodigo: cleanCodigo ? formatoCodigo : "NINGUNO",
        imagenFrente: urlFrente,
        imagenReverso: urlReverso,
        notas: cleanNotas,
        updatedAt: new Date().toISOString(),
      };

      if (entidad.docId) {
        await updateEntidad(entidad.docId, { tarjetaAfiliado: tarjetaPayload });
      }
      setImagenFrente(urlFrente);
      setImagenReverso(urlReverso);
      onSaved?.(tarjetaPayload);
      // Cambiar a vista de pase lista para mostrar
      if (cleanCodigo && tarjetaPayload.formatoCodigo !== "NINGUNO") {
        setVistaVer("codigo");
      } else if (urlFrente) {
        setVistaVer("frente");
      } else {
        setVistaVer("reverso");
      }
      setModo("ver");
    } catch (err) {
      setError(err?.message || "No se pudo guardar la tarjeta. Intenta nuevamente.");
    } finally {
      setSaving(false);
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

  const copiarCodigo = async () => {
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

  const alternarLadoFoto = () => {
    if (vistaVer === "frente" && tieneReverso) setVistaVer("reverso");
    else if (vistaVer === "reverso" && tieneFrente) setVistaVer("frente");
  };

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
        padding: 16,
        overflowY: "auto",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: modo === "ver" ? 440 : 540,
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
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 14 }}>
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
                {modo === "ver" ? nombreMostrar : `Tarjeta de ${entidad.name}`}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                {modo === "ver" ? entidad.name : "Afiliado / cliente leal"}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            {modo === "ver" && (
              <button
                type="button"
                onClick={() => setModo("editar")}
                title="Editar tarjeta"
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
            {/* Selector de vista (Código / Frente / Reverso) si hay más de una opción */}
            {Number(tieneCodigoDigital) + Number(tieneFrente) + Number(tieneReverso) > 1 && (
              <div
                style={{
                  display: "flex",
                  gap: 6,
                  padding: 4,
                  background: "var(--paper)",
                  border: "1px solid var(--line)",
                  borderRadius: 11,
                  marginBottom: 12,
                }}
              >
                {tieneCodigoDigital && (
                  <button
                    type="button"
                    onClick={() => setVistaVer("codigo")}
                    style={{
                      flex: 1,
                      padding: "7px 10px",
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 8,
                      border: "none",
                      background: vistaVer === "codigo" ? "var(--ink)" : "transparent",
                      color: vistaVer === "codigo" ? "var(--paper)" : "var(--ink-soft)",
                      cursor: "pointer",
                    }}
                  >
                    Código
                  </button>
                )}
                {tieneFrente && (
                  <button
                    type="button"
                    onClick={() => setVistaVer("frente")}
                    style={{
                      flex: 1,
                      padding: "7px 10px",
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 8,
                      border: "none",
                      background: vistaVer === "frente" ? "var(--ink)" : "transparent",
                      color: vistaVer === "frente" ? "var(--paper)" : "var(--ink-soft)",
                      cursor: "pointer",
                    }}
                  >
                    Frente
                  </button>
                )}
                {tieneReverso && (
                  <button
                    type="button"
                    onClick={() => setVistaVer("reverso")}
                    style={{
                      flex: 1,
                      padding: "7px 10px",
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 8,
                      border: "none",
                      background: vistaVer === "reverso" ? "var(--ink)" : "transparent",
                      color: vistaVer === "reverso" ? "var(--paper)" : "var(--ink-soft)",
                      cursor: "pointer",
                    }}
                  >
                    Reverso
                  </button>
                )}
              </div>
            )}

            {/* Tarjeta blanca brillante lista para escanear en caja */}
            <div
              style={{
                background: "#ffffff",
                color: "#111111",
                borderRadius: 16,
                padding: 18,
                border: "1px solid rgba(0,0,0,0.08)",
                boxShadow: "0 6px 24px rgba(0,0,0,0.12)",
              }}
            >
              {vistaVer === "codigo" && tieneCodigoDigital ? (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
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
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                  <div
                    onClick={tieneFrente && tieneReverso ? alternarLadoFoto : undefined}
                    style={{
                      width: "100%",
                      borderRadius: 12,
                      overflow: "hidden",
                      border: "1px solid #e2e8f0",
                      background: "#ffffff",
                      cursor: tieneFrente && tieneReverso ? "pointer" : "default",
                    }}
                  >
                    <img
                      src={vistaVer === "reverso" && tieneReverso ? imagenReverso : imagenFrente || imagenReverso}
                      alt={vistaVer === "reverso" ? "Reverso de la tarjeta" : "Frente de la tarjeta"}
                      style={{
                        width: "100%",
                        maxHeight: 280,
                        objectFit: "contain",
                        display: "block",
                        margin: "0 auto",
                      }}
                    />
                  </div>
                  {tieneFrente && tieneReverso && (
                    <button
                      type="button"
                      onClick={alternarLadoFoto}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "7px 14px",
                        fontSize: 12,
                        fontWeight: 600,
                        borderRadius: 99,
                        border: "1px solid #e2e8f0",
                        background: "#f8fafc",
                        color: "#0f172a",
                        cursor: "pointer",
                      }}
                    >
                      <RotateCw size={13} />
                      {vistaVer === "frente" ? "Ver reverso" : "Ver frente"}
                    </button>
                  )}
                  {codigo.trim() && (
                    <div
                      className="despensa-mono"
                      style={{
                        fontSize: 16,
                        fontWeight: 700,
                        letterSpacing: "0.06em",
                        color: "#111111",
                        marginTop: 2,
                      }}
                    >
                      {formatearCodigoLegible(codigo)}
                    </div>
                  )}
                </div>
              )}

              {notas.trim() && (
                <div
                  style={{
                    marginTop: 12,
                    paddingTop: 10,
                    borderTop: "1px dashed #e2e8f0",
                    fontSize: 12,
                    color: "#475569",
                    textAlign: "center",
                  }}
                >
                  {notas.trim()}
                </div>
              )}
            </div>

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
                  onClick={() => (checkoutFlow.onSeguirComprando ? checkoutFlow.onSeguirComprando() : onClose?.())}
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
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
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

            {/* Carga de ambos lados de la tarjeta (cámara o imagen) */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)", marginBottom: 6 }}>
                Fotos de la tarjeta (lado y lado)
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                  gap: 10,
                }}
              >
                <CardPhotoSlot
                  label="Frente"
                  sublabel="Lado frontal de la tarjeta"
                  value={imagenFrente}
                  processing={procesandoLado === "frente"}
                  onSelectFile={(f) => manejarImagenLado("frente", f)}
                  onClear={() => setImagenFrente("")}
                />
                <CardPhotoSlot
                  label="Reverso"
                  sublabel="Lado posterior / código"
                  value={imagenReverso}
                  processing={procesandoLado === "reverso"}
                  onSelectFile={(f) => manejarImagenLado("reverso", f)}
                  onClear={() => setImagenReverso("")}
                />
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 5 }}>
                Si alguna foto contiene un código de barras o QR legible, la app intentará leerlo automáticamente.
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
                  placeholder="Ej. 200145893210"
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
              <div style={{ fontSize: 12, color: "var(--stamp)", fontWeight: 500 }}>
                {error}
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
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
    </div>
  );

  return createPortal(content, document.body);
}
