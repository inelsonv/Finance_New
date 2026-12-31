import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, Crop, Image as ImageIcon, RotateCw, Shield, Upload, X } from "lucide-react";
import { comprimirImagenTarjeta } from "../lib/tarjetaAfiliado";
import { CardCropModal } from "./TarjetaAfiliadoModal.jsx";

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = String(dateStr).split("-");
  return y && m && d ? `${d}/${m}/${y}` : dateStr;
}

/**
 * Ranura de captura / carga de foto del carnet (frente o reverso) con el mismo
 * flujo de recorte automático y ajuste manual de bordes que la tarjeta Bravo.
 */
function CarnetFotoSlot({
  label,
  sublabel,
  value,
  autoRecortado,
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
        borderRadius: 11,
        background: "var(--card)",
        padding: 10,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)" }}>{label}</div>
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
                background: "var(--paper)",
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
                background: "var(--paper)",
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
          borderRadius: 10,
          border: value ? "1px solid rgba(15, 23, 42, 0.14)" : "1.5px dashed var(--line)",
          background: value ? "#0f172a" : "var(--paper)",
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
              }}
            />
            {autoRecortado && (
              <span
                style={{
                  position: "absolute",
                  bottom: 6,
                  left: 6,
                  fontSize: 9.5,
                  fontWeight: 600,
                  padding: "2px 6px",
                  borderRadius: 5,
                  background: "rgba(15, 23, 42, 0.78)",
                  color: "#f8fafc",
                }}
              >
                Bordes ajustados
              </span>
            )}
          </>
        ) : (
          <div style={{ textAlign: "center", padding: 10, color: "var(--ink-soft)" }}>
            <ImageIcon size={22} style={{ margin: "0 auto 4px", opacity: 0.6 }} />
            <div style={{ fontSize: 11 }}>{processing ? "Detectando bordes…" : "Sin foto todavía"}</div>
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
            background: "var(--sage-bg)",
            color: "var(--sage)",
            border: "1px solid var(--sage)",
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
            background: "var(--paper)",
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

/**
 * Sección dentro del formulario de Seguros para adjuntar el carnet por foto
 * (frente y reverso opcional), con detección automática de bordes y recorte manual.
 */
export function SeguroCarnetFotoUploader({
  frente,
  reverso,
  onChangeFrente,
  onChangeReverso,
}) {
  const [originalFrente, setOriginalFrente] = useState("");
  const [originalReverso, setOriginalReverso] = useState("");
  const [cropRectFrente, setCropRectFrente] = useState(null);
  const [cropRectReverso, setCropRectReverso] = useState(null);
  const [autoCropInfo, setAutoCropInfo] = useState({ frente: false, reverso: false });
  const [procesandoLado, setProcesandoLado] = useState(null);
  const [cropModalLado, setCropModalLado] = useState(null);
  const [errorFoto, setErrorFoto] = useState("");

  const manejarFoto = async (lado, file) => {
    setErrorFoto("");
    setProcesandoLado(lado);
    try {
      const { dataUrl, originalUrl, cropRect, autoRecortado } = await comprimirImagenTarjeta(file, {
        autoRecortar: true,
      });
      if (lado === "frente") {
        onChangeFrente(dataUrl);
        setOriginalFrente(originalUrl);
        setCropRectFrente(cropRect);
      } else {
        onChangeReverso(dataUrl);
        setOriginalReverso(originalUrl);
        setCropRectReverso(cropRect);
      }
      setAutoCropInfo((prev) => ({ ...prev, [lado]: autoRecortado }));
    } catch (err) {
      setErrorFoto(err?.message || "No se pudo procesar la foto del carnet.");
    } finally {
      setProcesandoLado(null);
    }
  };

  return (
    <div
      style={{
        border: "1px solid var(--line)",
        borderRadius: 10,
        padding: 12,
        marginBottom: 10,
        background: "var(--paper)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
          marginBottom: 8,
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 12.5,
            fontWeight: 600,
            color: "var(--ink)",
          }}
        >
          <Camera size={14} style={{ color: "var(--sage)" }} />
          Carnet del seguro (foto)
        </span>
        <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>
          Toma o sube la foto igual que tu tarjeta de afiliado · Se recorta automáticamente
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 10,
        }}
      >
        <CarnetFotoSlot
          label="Frente del carnet"
          sublabel="Foto principal de tu póliza o carnet"
          value={frente}
          autoRecortado={autoCropInfo.frente}
          processing={procesandoLado === "frente"}
          onSelectFile={(file) => manejarFoto("frente", file)}
          onAdjustCrop={() => setCropModalLado("frente")}
          onClear={() => {
            onChangeFrente("");
            setOriginalFrente("");
            setCropRectFrente(null);
            setAutoCropInfo((prev) => ({ ...prev, frente: false }));
          }}
        />
        <CarnetFotoSlot
          label="Reverso (opcional)"
          sublabel="Teléfonos de asistencia o condiciones"
          value={reverso}
          autoRecortado={autoCropInfo.reverso}
          processing={procesandoLado === "reverso"}
          onSelectFile={(file) => manejarFoto("reverso", file)}
          onAdjustCrop={() => setCropModalLado("reverso")}
          onClear={() => {
            onChangeReverso("");
            setOriginalReverso("");
            setCropRectReverso(null);
            setAutoCropInfo((prev) => ({ ...prev, reverso: false }));
          }}
        />
      </div>

      {errorFoto && (
        <div style={{ marginTop: 8, fontSize: 11.5, color: "var(--stamp)" }}>{errorFoto}</div>
      )}

      {cropModalLado && (
        <CardCropModal
          imageUrl={
            cropModalLado === "frente"
              ? originalFrente || frente
              : originalReverso || reverso
          }
          initialRect={cropModalLado === "frente" ? cropRectFrente : cropRectReverso}
          ladoLabel={cropModalLado === "frente" ? "Frente del carnet" : "Reverso del carnet"}
          onApply={(croppedUrl, nextRect) => {
            if (cropModalLado === "frente") {
              onChangeFrente(croppedUrl);
              setCropRectFrente(nextRect);
            } else {
              onChangeReverso(croppedUrl);
              setCropRectReverso(nextRect);
            }
            setCropModalLado(null);
          }}
          onClose={() => setCropModalLado(null)}
        />
      )}
    </div>
  );
}

/**
 * Vista interactiva tipo tarjeta 3D para mostrar la foto del carnet en grande
 * (con giro frente/reverso si ambas caras están guardadas).
 */
export function SeguroCarnetFotoModal({ seguro, onClose }) {
  const tieneFrente = Boolean(seguro?.carnetFotoFrente);
  const tieneReverso = Boolean(seguro?.carnetFotoReverso);
  const [isFlipped, setIsFlipped] = useState(() => !tieneFrente && tieneReverso);
  const [isRotating, setIsRotating] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    setIsFlipped(!tieneFrente && tieneReverso);
  }, [seguro?.id, tieneFrente, tieneReverso]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!seguro || (!tieneFrente && !tieneReverso) || typeof document === "undefined") {
    return null;
  }

  const toggleFlip = () => {
    if (!tieneFrente || !tieneReverso) return;
    setIsFlipped((prev) => !prev);
    setIsRotating(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setIsRotating(false), 680);
  };

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1320,
        background: "rgba(10, 14, 22, 0.82)",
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
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 14.5,
                fontWeight: 700,
                color: "var(--ink)",
              }}
            >
              <Shield size={15} style={{ color: "var(--sage)", flexShrink: 0 }} />
              <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {seguro.nombre || "Carnet de seguro"}
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
              {[
                seguro.entidadName || seguro.arsNombre,
                seguro.activoNombre,
                seguro.numeroPoliza ? `Póliza ${seguro.numeroPoliza}` : null,
              ]
                .filter(Boolean)
                .join(" · ") || "Carnet digital"}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar carnet"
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
              flexShrink: 0,
            }}
          >
            <X size={15} />
          </button>
        </div>

        <div className="despensa-loyalty-flip-scene">
          <div
            className={`despensa-loyalty-flip-card${isFlipped ? " is-flipped" : ""}${isRotating ? " is-rotating" : ""}`}
            onClick={toggleFlip}
            role={tieneFrente && tieneReverso ? "button" : undefined}
            tabIndex={tieneFrente && tieneReverso ? 0 : undefined}
            onKeyDown={(e) => {
              if (tieneFrente && tieneReverso && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                toggleFlip();
              }
            }}
          >
            <div className="despensa-loyalty-flip-face despensa-loyalty-flip-face--front">
              {tieneFrente && (
                <img
                  src={seguro.carnetFotoFrente}
                  alt={`Frente de ${seguro.nombre}`}
                  className="despensa-loyalty-flip-img"
                />
              )}
            </div>
            <div className="despensa-loyalty-flip-face despensa-loyalty-flip-face--back">
              {tieneReverso && (
                <img
                  src={seguro.carnetFotoReverso}
                  alt={`Reverso de ${seguro.nombre}`}
                  className="despensa-loyalty-flip-img"
                />
              )}
            </div>
          </div>
        </div>

        {tieneFrente && tieneReverso && (
          <div style={{ display: "flex", justifyContent: "center" }}>
            <button
              type="button"
              onClick={toggleFlip}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 12px",
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                color: "var(--ink)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <RotateCw size={13} />
              {isFlipped ? "Ver frente" : "Ver reverso"}
            </button>
          </div>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 8,
            paddingTop: 10,
            borderTop: "1px solid var(--line-soft)",
            fontSize: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 10, textTransform: "uppercase", color: "var(--ink-soft)" }}>
              No. de póliza
            </div>
            <div className="despensa-mono" style={{ fontWeight: 600, color: "var(--ink)", marginTop: 2 }}>
              {seguro.numeroPoliza || seguro.numeroAfiliado || "—"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 10, textTransform: "uppercase", color: "var(--ink-soft)" }}>
              Vigencia hasta
            </div>
            <div className="despensa-mono" style={{ fontWeight: 600, color: "var(--ink)", marginTop: 2 }}>
              {seguro.fechaVencimiento ? formatDateDisplay(seguro.fechaVencimiento) : "—"}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
