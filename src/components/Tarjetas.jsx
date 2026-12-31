import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2, X, Landmark, Pencil, Check, Layers, List, ShieldCheck, Settings, Camera, Sparkles, Palette } from "lucide-react";
import { addTarjeta, deleteTarjeta, updateTarjetaEstado, updateTarjeta, uploadTarjetaImagen, watchBankBalances } from "../lib/db";
import { auth } from "../firebase";
import { findBankItemsForTarjeta } from "../lib/bankBalanceLink";
import { confirm } from "../lib/confirm";
import Switch from "./Switch.jsx";
import TarjetasApiladas from "./TarjetasApiladas.jsx";
import CrudTable, { CrudViewToggle, useIsMobile } from "./CrudTable.jsx";
import AumentoPctInline from "./AumentoPctInline.jsx";
import { resumirAsignacionesPorDestino } from "../lib/presupuestoIngreso";
import { evaluarResumenLiquidezTarjetasHoy, normalizarConfigLiquidezTarjeta } from "../lib/liquidezTarjetaQuincena";
import { digitalizarImagenTarjeta } from "../lib/tarjetaAfiliado";
import { CardCropModal, CardPhotoSlot } from "./TarjetaAfiliadoModal.jsx";
import { COLORES_TARJETA as COLORES, EmulatedCardVisual, TarjetaDisenoPicker, resolverEntidadTarjeta } from "./TarjetaVisualDiseno.jsx";
import { AppTooltip, InfoTooltip } from "./AppTooltip.jsx";

const ESTADOS = ["Activa", "Bloqueada", "Cancelada"];
const TIPOS_TARJETA = ["Crédito", "Débito"];
const MARCAS = ["Mastercard", "Visa", "Amex", "Otra"];

async function resolverUrlImagenFrenteTarjeta(valor, tarjetaId) {
  const clean = String(valor || "").trim();
  if (!clean) return "";
  if (!clean.startsWith("data:image/")) return clean;
  try {
    const resp = await fetch(clean);
    const blob = await resp.blob();
    const url = await uploadTarjetaImagen(tarjetaId, blob);
    return url || clean;
  } catch {
    return clean;
  }
}

export function CardVisual({ tarjeta, entidades = [] }) {
  const imagenFrente = String(tarjeta.imagenFrente || "").trim();
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [imagenFrente]);

  if (imagenFrente && !imgError) {
    const tieneSaldoRD = tarjeta.saldoActual != null;
    const tieneSaldoUSD = Boolean(tarjeta.tieneMonedaSecundaria && tarjeta.saldoActualUSD != null);
    const mostrarPie = tieneSaldoRD || tieneSaldoUSD || Boolean(tarjeta.ultimos4);

    return (
      <div
        style={{
          width: "100%",
          maxWidth: 300,
          aspectRatio: "1.586 / 1",
          borderRadius: 14,
          background: "#0f172a",
          color: "#ffffff",
          position: "relative",
          overflow: "hidden",
          boxShadow: "0 8px 20px rgba(0,0,0,0.22)",
          flexShrink: 0,
        }}
      >
        <img
          src={imagenFrente}
          alt={tarjeta.nombre || "Tarjeta"}
          draggable={false}
          onError={() => setImgError(true)}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
            transform: "scale(1.018)",
            pointerEvents: "none",
            userSelect: "none",
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: 14,
            boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.18), inset 0 1px 0 rgba(255,255,255,0.24)",
            pointerEvents: "none",
            zIndex: 2,
          }}
        />
        {mostrarPie && (
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              padding: "18px 14px 10px",
              background: "linear-gradient(180deg, rgba(15, 23, 42, 0) 0%, rgba(15, 23, 42, 0.72) 55%, rgba(15, 23, 42, 0.88) 100%)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              gap: 8,
              pointerEvents: "none",
            }}
          >
            <div style={{ fontSize: 10.5, lineHeight: 1.35, color: "#ffffff", textShadow: "0 1px 2px rgba(0,0,0,0.5)" }}>
              {tieneSaldoRD && (
                <div className="despensa-mono" style={{ fontWeight: 700 }}>
                  RD$ {Number(tarjeta.saldoActual).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  <AumentoPctInline actual={tarjeta.saldoActual} anterior={tarjeta.saldoAnterior} prefijo="RD$" color="#ffffff" />
                </div>
              )}
              {tieneSaldoUSD && (
                <div className="despensa-mono" style={{ fontWeight: 700 }}>
                  US$ {Number(tarjeta.saldoActualUSD).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  <AumentoPctInline actual={tarjeta.saldoActualUSD} anterior={tarjeta.saldoAnteriorUSD} prefijo="US$" color="#ffffff" />
                </div>
              )}
            </div>
            {tarjeta.ultimos4 && (
              <span
                className="despensa-mono"
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  padding: "2px 7px",
                  borderRadius: 6,
                  background: "rgba(15, 23, 42, 0.62)",
                  color: "#ffffff",
                  border: "1px solid rgba(255, 255, 255, 0.2)",
                  whiteSpace: "nowrap",
                }}
              >
                •••• {tarjeta.ultimos4}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  return <EmulatedCardVisual tarjeta={tarjeta} entidades={entidades} />;
}

function TarjetaFrenteImagenField({ value, onChange }) {
  const [originalUrl, setOriginalUrl] = useState("");
  const [cropRect, setCropRect] = useState(null);
  const [autoRecortado, setAutoRecortado] = useState(false);
  const [acabadoDigital, setAcabadoDigital] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!value) {
      setOriginalUrl("");
      setCropRect(null);
      setAutoRecortado(false);
      setAviso("");
    }
  }, [value]);

  const ejecutarDigitalizacion = async (source, { usarAcabado = acabadoDigital, rect = null } = {}) => {
    setError("");
    setAviso("");
    setProcessing(true);
    try {
      const res = await digitalizarImagenTarjeta(source, {
        cropRect: rect,
        autoRecortar: !rect,
        acabadoDigital: usarAcabado,
      });
      onChange(res.dataUrl);
      if (res.originalUrl) setOriginalUrl(res.originalUrl);
      setCropRect(res.cropRect || rect || null);
      setAutoRecortado(Boolean(res.autoRecortado || res.esquinasLimpias));
      if (res.perspectivaCorregida) {
        setAviso("Tarjeta enderezada y digitalizada sin fondo blanco ni bordes sobrantes.");
      } else if (res.esquinasLimpias || res.autoRecortado) {
        setAviso("Tarjeta digitalizada: fondo blanco eliminado y esquinas ajustadas al borde.");
      } else {
        setAviso("Tarjeta digitalizada lista para guardar.");
      }
    } catch (err) {
      setError(err?.message || "No se pudo digitalizar la imagen.");
    } finally {
      setProcessing(false);
    }
  };

  const manejarArchivo = async (file) => {
    await ejecutarDigitalizacion(file, { usarAcabado: acabadoDigital, rect: null });
  };

  const cambiarAcabado = async (nuevoAcabado) => {
    setAcabadoDigital(nuevoAcabado);
    const fuente = originalUrl || value;
    if (!fuente) return;
    await ejecutarDigitalizacion(fuente, { usarAcabado: nuevoAcabado, rect: cropRect });
  };

  return (
    <div style={{ marginBottom: 8 }}>
      <CardPhotoSlot
        label="Imagen de la tarjeta (solo frente)"
        sublabel="Se digitaliza automáticamente al subir: elimina fondo blanco y deja los bordes limpios."
        value={value}
        autoRecortado={autoRecortado}
        badgeLabel={acabadoDigital ? "Digitalizada · Sin fondo" : "Sin fondo · Color original"}
        processingLabel="Digitalizando tarjeta…"
        processing={processing}
        onSelectFile={manejarArchivo}
        onAdjustCrop={() => setCropOpen(true)}
        onClear={() => {
          onChange("");
          setOriginalUrl("");
          setCropRect(null);
          setAutoRecortado(false);
          setAviso("");
          setError("");
        }}
      />

      {value && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
          <div style={{ display: "inline-flex", background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: 2, gap: 2 }}>
            <button
              type="button"
              disabled={processing}
              onClick={() => cambiarAcabado(true)}
              style={{
                padding: "4px 8px",
                borderRadius: 6,
                border: "none",
                fontSize: 11,
                fontWeight: 600,
                cursor: processing ? "wait" : "pointer",
                background: acabadoDigital ? "var(--ink)" : "transparent",
                color: acabadoDigital ? "var(--card)" : "var(--ink-soft)",
              }}
            >
              Acabado digital
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => cambiarAcabado(false)}
              style={{
                padding: "4px 8px",
                borderRadius: 6,
                border: "none",
                fontSize: 11,
                fontWeight: 600,
                cursor: processing ? "wait" : "pointer",
                background: !acabadoDigital ? "var(--ink)" : "transparent",
                color: !acabadoDigital ? "var(--card)" : "var(--ink-soft)",
              }}
            >
              Color original
            </button>
          </div>

          {!originalUrl && (
            <button
              type="button"
              disabled={processing}
              onClick={() => ejecutarDigitalizacion(value, { usarAcabado: acabadoDigital, rect: null })}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "4px 9px",
                borderRadius: 7,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                color: "var(--ink)",
                fontSize: 11,
                fontWeight: 600,
                cursor: processing ? "wait" : "pointer",
              }}
            >
              <Sparkles size={11} /> {processing ? "Digitalizando…" : "Limpiar bordes"}
            </button>
          )}
        </div>
      )}

      {aviso && (
        <div style={{ fontSize: 11, color: "var(--sage)", marginTop: 4 }}>
          {aviso}
        </div>
      )}
      {error && (
        <div style={{ fontSize: 11, color: "var(--stamp)", marginTop: 4 }}>
          {error}
        </div>
      )}
      {cropOpen && (originalUrl || value) && (
        <CardCropModal
          imageUrl={originalUrl || value}
          initialRect={cropRect}
          ladoLabel="Frente"
          acabadoDigital={acabadoDigital}
          onApply={(croppedUrl, newRect) => {
            onChange(croppedUrl);
            setCropRect(newRect);
            setAutoRecortado(true);
            setAviso("Recorte aplicado y bordes limpiados sin fondo blanco.");
            setCropOpen(false);
          }}
          onClose={() => setCropOpen(false)}
        />
      )}
    </div>
  );
}

function TarjetaImagenModal({ tarjeta, entidades = [], onClose }) {
  const [modo, setModo] = useState(tarjeta?.imagenFrente ? "foto" : "emulado");
  const [color, setColor] = useState(tarjeta?.color || "gold");
  const [marca, setMarca] = useState(tarjeta?.marca || "Mastercard");
  const [logoPosicion, setLogoPosicion] = useState(tarjeta?.logoPosicion || "top-left");
  const [imagenFrente, setImagenFrente] = useState(tarjeta?.imagenFrente || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!tarjeta || typeof document === "undefined") return null;

  const entidadAsociada = resolverEntidadTarjeta(tarjeta, entidades);
  const previewTarjeta = {
    ...tarjeta,
    color,
    marca,
    logoPosicion,
    entidadLogoUrl: entidadAsociada?.logoUrl || tarjeta.entidadLogoUrl || "",
    imagenFrente: modo === "foto" ? imagenFrente : "",
  };

  const guardar = async () => {
    setSaving(true);
    setError("");
    try {
      const urlFinal = modo === "foto" ? await resolverUrlImagenFrenteTarjeta(imagenFrente, tarjeta.id) : "";
      await updateTarjeta(tarjeta.id, {
        color,
        marca,
        logoPosicion,
        entidadLogoUrl: entidadAsociada?.logoUrl || tarjeta.entidadLogoUrl || "",
        imagenFrente: urlFinal,
      });
      onClose?.();
    } catch (err) {
      setError(err?.message || "No se pudo guardar el diseño de la tarjeta.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1200,
        background: "rgba(10, 14, 22, 0.72)",
        backdropFilter: "blur(4px)",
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
          maxWidth: 440,
          maxHeight: "90dvh",
          overflowY: "auto",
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
            <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              Diseño de la tarjeta
            </div>
            <div style={{ fontSize: 11.5, color: "var(--ink-soft)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {tarjeta.nombre}{tarjeta.ultimos4 ? ` •••• ${tarjeta.ultimos4}` : ""}{tarjeta.entidadName ? ` · ${tarjeta.entidadName}` : ""}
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
              flexShrink: 0,
            }}
          >
            <X size={15} />
          </button>
        </div>

        <div style={{ display: "flex", justifyContent: "center" }}>
          <CardVisual tarjeta={previewTarjeta} entidades={entidades} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, padding: 3, background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 10 }}>
          <button
            type="button"
            onClick={() => setModo("emulado")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "7px 10px",
              borderRadius: 7,
              border: "none",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              background: modo === "emulado" ? "var(--ink)" : "transparent",
              color: modo === "emulado" ? "var(--card)" : "var(--ink-soft)",
            }}
          >
            <Palette size={13} /> Diseño emulado
          </button>
          <button
            type="button"
            onClick={() => setModo("foto")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "7px 10px",
              borderRadius: 7,
              border: "none",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              background: modo === "foto" ? "var(--ink)" : "transparent",
              color: modo === "foto" ? "var(--card)" : "var(--ink-soft)",
            }}
          >
            <Camera size={13} /> Foto opcional
          </button>
        </div>

        {modo === "emulado" ? (
          <TarjetaDisenoPicker
            color={color}
            marca={marca}
            logoPosicion={logoPosicion}
            entidad={entidadAsociada}
            entidadName={tarjeta.entidadName}
            marcas={MARCAS}
            onChangeColor={setColor}
            onChangeMarca={setMarca}
            onChangeLogoPosicion={setLogoPosicion}
          />
        ) : (
          <TarjetaFrenteImagenField value={imagenFrente} onChange={setImagenFrente} />
        )}

        {error && (
          <div style={{ fontSize: 12, color: "var(--stamp)" }}>{error}</div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            onClick={guardar}
            disabled={saving}
            style={{
              flex: 1,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "9px 14px",
              fontSize: 13,
              fontWeight: 700,
              background: "var(--sage)",
              color: "#ffffff",
              border: "none",
              borderRadius: 9,
              cursor: saving ? "wait" : "pointer",
            }}
          >
            <Check size={15} /> {saving ? "Guardando…" : "Guardar diseño"}
          </button>
          <button
            type="button"
            onClick={onClose}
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
      </div>
    </div>,
    document.body
  );
}

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function CategoriasToggleList({ f, setF, categoriasGasto }) {
  const nombres = (categoriasGasto || []).map((c) => c.nombre);
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>Habilitar categorías de gasto</span>
        <Switch
          checked={f.restringirCategorias}
          onChange={() => setF({ ...f, restringirCategorias: !f.restringirCategorias })}
        />
      </div>
      {f.restringirCategorias && (
        <>
          {nombres.length === 0 ? (
            <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>No tienes categorías de gasto creadas todavía.</div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {nombres.map((n) => {
                const activa = f.categoriasHabilitadas.includes(n);
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() =>
                      setF({
                        ...f,
                        categoriasHabilitadas: activa
                          ? f.categoriasHabilitadas.filter((c) => c !== n)
                          : [...f.categoriasHabilitadas, n],
                      })
                    }
                    style={{
                      padding: "6px 12px",
                      fontSize: 12,
                      fontWeight: 500,
                      borderRadius: 20,
                      border: `1px solid ${activa ? "var(--sage)" : "var(--line)"}`,
                      background: activa ? "var(--sage-bg)" : "var(--paper)",
                      color: activa ? "var(--sage)" : "var(--ink-soft)",
                      cursor: "pointer",
                    }}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          )}
          <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 6 }}>
            Solo se podrán registrar gastos con esta tarjeta en las categorías activas.
          </div>
        </>
      )}
    </div>
  );
}

const emptyForm = () => ({
  nombre: "Tarjeta de Credito Local",
  tipoTarjeta: "Crédito",
  entidadId: "",
  ultimos4: "6011",
  limiteCredito: "41000",
  tasaInteres: "",
  pagoMinimo: "4272.13",
  fechaCorte: "25",
  fechaPago: "20",
  estado: "Activa",
  notas: "",
  color: "azul",
  marca: "Visa",
  saldoActual: "48436.90",
  tieneMonedaSecundaria: true,
  limiteCreditoUSD: "500",
  pagoMinimoUSD: "25.22",
  saldoActualUSD: "336.49",
  tasaTAE: "",
  montoMora: "",
  diasGracia: "22",
  fechaVencimientoPlastico: "2029-01",
  restringirCategorias: false,
  categoriasHabilitadas: [],
  imagenFrente: "",
  disenoBanco: "auto",
  logoPosicion: "top-left",
});

function toEditForm(t) {
  return {
    nombre: t.nombre || "",
    tipoTarjeta: t.tipoTarjeta || "Crédito",
    entidadId: t.entidadId || "",
    ultimos4: t.ultimos4 || "",
    limiteCredito: t.limiteCredito != null ? String(t.limiteCredito) : "",
    tasaInteres: t.tasaInteres != null ? String(t.tasaInteres) : "",
    pagoMinimo: t.pagoMinimo != null ? String(t.pagoMinimo) : "",
    fechaCorte: t.fechaCorte != null ? String(t.fechaCorte) : "",
    fechaPago: t.fechaPago != null ? String(t.fechaPago) : "",
    estado: t.estado || "Activa",
    notas: t.notas || "",
    color: t.color || "azul",
    marca: t.marca || "Visa",
    saldoActual: t.saldoActual != null ? String(t.saldoActual) : "",
    tieneMonedaSecundaria: !!t.tieneMonedaSecundaria,
    limiteCreditoUSD: t.limiteCreditoUSD != null ? String(t.limiteCreditoUSD) : "",
    pagoMinimoUSD: t.pagoMinimoUSD != null ? String(t.pagoMinimoUSD) : "",
    saldoActualUSD: t.saldoActualUSD != null ? String(t.saldoActualUSD) : "",
    tasaTAE: t.tasaTAE != null ? String(t.tasaTAE) : "",
    montoMora: t.montoMora != null ? String(t.montoMora) : "",
    diasGracia: t.diasGracia != null ? String(t.diasGracia) : "22",
    fechaVencimientoPlastico: t.fechaVencimientoPlastico || "",
    restringirCategorias: Array.isArray(t.categoriasHabilitadas),
    categoriasHabilitadas: Array.isArray(t.categoriasHabilitadas) ? t.categoriasHabilitadas : [],
    imagenFrente: t.imagenFrente || "",
    disenoBanco: t.disenoBanco || "auto",
    logoPosicion: t.logoPosicion || "top-left",
  };
}

export default function Tarjetas({
  tarjetas,
  entidades,
  movimientos,
  categoriasGasto,
  asignacionesExtraordinarias = [],
  focusTarjetaId,
  fuentesIngreso = [],
  ingresosPuntuales = [],
  ingresosReportados = [],
  vacaciones = [],
  presupuesto = {},
  presupuestoYear,
  prestamos = [],
  contratos = [],
  eventos = [],
  metasAhorro = [],
  renovaciones = [],
  diezmoConfig = null,
  cuentas = [],
  ordenesCompra = [],
  products = [],
  checklistTodos = {},
  diasCobro = [15, 30],
  tipoCambio,
  liquidezTarjetaConfig = null,
  onNavigate,
}) {
  const isMobile = useIsMobile();
  const [showForm, setShowForm] = useState(false);
  const [vistaApilada, setVistaApilada] = useState(false);
  const [vistaModo, setVistaModo] = useState(() => {
    try {
      const saved = localStorage.getItem("smart-finance-tarjetas-vista");
      if (saved === "tabla" || saved === "tarjetas") return saved;
    } catch {}
    return "tabla";
  });
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [bankBalances, setBankBalances] = useState(null);
  const [tarjetaImagenModal, setTarjetaImagenModal] = useState(null);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return undefined;
    return watchBankBalances(uid, setBankBalances, () => {});
  }, []);

  const cambiarVistaModo = (modo) => {
    setVistaApilada(false);
    setVistaModo(modo);
    try {
      localStorage.setItem("smart-finance-tarjetas-vista", modo);
    } catch {}
  };

  useEffect(() => {
    if (focusTarjetaId) {
      setVistaApilada(false);
    }
  }, [focusTarjetaId]);

  const pagadoPorTarjeta = useMemo(() => {
    const map = {};
    for (const m of movimientos) {
      if (m.category !== "Pago de tarjeta" || !m.tarjetaId) continue;
      map[m.tarjetaId] = (map[m.tarjetaId] || 0) + (Number(m.amount) || 0);
    }
    return map;
  }, [movimientos]);

  const asignacionesPorTarjeta = useMemo(
    () => resumirAsignacionesPorDestino(asignacionesExtraordinarias).porTarjeta,
    [asignacionesExtraordinarias]
  );

  const liquidezCfg = useMemo(
    () => normalizarConfigLiquidezTarjeta(liquidezTarjetaConfig),
    [liquidezTarjetaConfig]
  );

  const ciclosLiquidez = useMemo(() => {
    if (!liquidezCfg.activo) return [];
    return evaluarResumenLiquidezTarjetasHoy({
      tarjetas,
      movimientos,
      fuentesIngreso,
      ingresosPuntuales,
      ingresosReportados,
      vacaciones,
      presupuesto,
      presupuestoYear,
      categoriasGasto,
      prestamos,
      contratos,
      eventos,
      metasAhorro,
      renovaciones,
      diezmoConfig,
      cuentas,
      entidades,
      ordenesCompra,
      products,
      checklistTodos,
      diasCobro,
      tipoCambio,
      config: liquidezCfg,
    });
  }, [
    liquidezCfg,
    tarjetas,
    movimientos,
    fuentesIngreso,
    ingresosPuntuales,
    ingresosReportados,
    vacaciones,
    presupuesto,
    presupuestoYear,
    categoriasGasto,
    prestamos,
    contratos,
    eventos,
    metasAhorro,
    renovaciones,
    diezmoConfig,
    cuentas,
    entidades,
    ordenesCompra,
    products,
    checklistTodos,
    diasCobro,
    tipoCambio,
  ]);

  const compradoPorTarjeta = useMemo(() => {
    const map = {};
    for (const m of movimientos) {
      if (m.metodoPago !== "Tarjeta de crédito" || !m.tarjetaId) continue;
      map[m.tarjetaId] = (map[m.tarjetaId] || 0) + (Number(m.amount) || 0);
    }
    return map;
  }, [movimientos]);

  const startEdit = (t) => {
    setEditingId(t.id);
    setEditForm(toEditForm(t));
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(null);
    setEditError(null);
  };

  const handleAdd = async () => {
    const nombre = form.nombre.trim();
    if (!nombre) {
      setFormError("Ingresa un nombre para la tarjeta");
      return;
    }
    if (!form.entidadId) {
      setFormError("Selecciona la entidad emisora");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const entidad = entidades.find((e) => e.docId === form.entidadId);
      const urlImagenFrente = await resolverUrlImagenFrenteTarjeta(form.imagenFrente, `nueva_${Date.now()}`);
      await addTarjeta({
        nombre,
        tipoTarjeta: form.tipoTarjeta,
        entidadId: form.entidadId,
        entidadName: entidad ? entidad.name : "",
        entidadLogoUrl: entidad?.logoUrl || "",
        ultimos4: form.ultimos4.trim(),
        limiteCredito: parseFloat(form.limiteCredito) || null,
        tasaInteres: parseFloat(form.tasaInteres) || null,
        pagoMinimo: parseFloat(form.pagoMinimo) || null,
        fechaCorte: parseInt(form.fechaCorte, 10) || null,
        fechaPago: parseInt(form.fechaPago, 10) || null,
        estado: form.estado,
        notas: form.notas.trim(),
        color: form.color,
        marca: form.marca,
        saldoActual: parseFloat(form.saldoActual) || null,
        tieneMonedaSecundaria: !!form.tieneMonedaSecundaria,
        limiteCreditoUSD: form.tieneMonedaSecundaria ? parseFloat(form.limiteCreditoUSD) || null : null,
        pagoMinimoUSD: form.tieneMonedaSecundaria ? parseFloat(form.pagoMinimoUSD) || null : null,
        saldoActualUSD: form.tieneMonedaSecundaria ? parseFloat(form.saldoActualUSD) || null : null,
        tasaTAE: parseFloat(form.tasaTAE) || null,
        montoMora: parseFloat(form.montoMora) || null,
        diasGracia: parseInt(form.diasGracia, 10) || 22,
        fechaVencimientoPlastico: form.fechaVencimientoPlastico || null,
        categoriasHabilitadas: form.restringirCategorias ? form.categoriasHabilitadas : null,
        imagenFrente: urlImagenFrente,
        disenoBanco: form.disenoBanco || "auto",
        logoPosicion: form.logoPosicion || "top-left",
      });
      setForm(emptyForm());
      setShowForm(false);
    } catch (err) {
      setFormError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    if (!editForm.entidadId) {
      setEditError("Selecciona la entidad emisora");
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const entidad = entidades.find((e) => e.docId === editForm.entidadId);
      const tarjetaOrig = tarjetas.find((t) => t.id === editingId);
      const nuevoSaldoRD = parseFloat(editForm.saldoActual) || null;
      const nuevoSaldoUSD = editForm.tieneMonedaSecundaria ? parseFloat(editForm.saldoActualUSD) || null : null;
      const prevSaldoRD = tarjetaOrig?.saldoActual != null ? Number(tarjetaOrig.saldoActual) : null;
      const prevSaldoUSD = tarjetaOrig?.saldoActualUSD != null ? Number(tarjetaOrig.saldoActualUSD) : null;
      const cambioRD = nuevoSaldoRD != null && prevSaldoRD != null && Math.abs(nuevoSaldoRD - prevSaldoRD) >= 0.01;
      const cambioUSD = nuevoSaldoUSD != null && prevSaldoUSD != null && Math.abs(nuevoSaldoUSD - prevSaldoUSD) >= 0.01;

      const urlImagenFrente = await resolverUrlImagenFrenteTarjeta(editForm.imagenFrente, editingId);
      await updateTarjeta(editingId, {
        tipoTarjeta: editForm.tipoTarjeta,
        entidadId: editForm.entidadId,
        entidadName: entidad ? entidad.name : "",
        entidadLogoUrl: entidad?.logoUrl || "",
        ultimos4: editForm.ultimos4.trim(),
        limiteCredito: parseFloat(editForm.limiteCredito) || null,
        tasaInteres: parseFloat(editForm.tasaInteres) || null,
        pagoMinimo: parseFloat(editForm.pagoMinimo) || null,
        fechaCorte: parseInt(editForm.fechaCorte, 10) || null,
        fechaPago: parseInt(editForm.fechaPago, 10) || null,
        estado: editForm.estado,
        notas: editForm.notas.trim(),
        color: editForm.color,
        marca: editForm.marca,
        saldoActual: nuevoSaldoRD,
        ...(cambioRD ? { saldoAnterior: prevSaldoRD } : {}),
        tieneMonedaSecundaria: !!editForm.tieneMonedaSecundaria,
        limiteCreditoUSD: editForm.tieneMonedaSecundaria ? parseFloat(editForm.limiteCreditoUSD) || null : null,
        pagoMinimoUSD: editForm.tieneMonedaSecundaria ? parseFloat(editForm.pagoMinimoUSD) || null : null,
        saldoActualUSD: nuevoSaldoUSD,
        ...(cambioUSD ? { saldoAnteriorUSD: prevSaldoUSD } : {}),
        tasaTAE: parseFloat(editForm.tasaTAE) || null,
        montoMora: parseFloat(editForm.montoMora) || null,
        diasGracia: parseInt(editForm.diasGracia, 10) || 22,
        fechaVencimientoPlastico: editForm.fechaVencimientoPlastico || null,
        categoriasHabilitadas: editForm.restringirCategorias ? editForm.categoriasHabilitadas : null,
        imagenFrente: urlImagenFrente,
        disenoBanco: editForm.disenoBanco || "auto",
        logoPosicion: editForm.logoPosicion || "top-left",
      });
      cancelEdit();
    } catch (err) {
      setEditError(err.message || String(err));
    } finally {
      setEditSaving(false);
    }
  };

  const renderEditForm = () => (
    <div>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.5fr 0.7fr", gap: 8, marginBottom: 8 }}>
        <select
          value={editForm.entidadId}
          onChange={(e) => setEditForm({ ...editForm, entidadId: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          <option value="">Entidad emisora…</option>
          {entidades.map((e) => (
            <option key={e.docId} value={e.docId}>{e.name}</option>
          ))}
        </select>
        <input
          className="despensa-mono"
          placeholder="****1234"
          maxLength={4}
          value={editForm.ultimos4}
          onChange={(e) => setEditForm({ ...editForm, ultimos4: e.target.value.replace(/\D/g, "") })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
      </div>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
        <select
          value={editForm.tipoTarjeta}
          onChange={(e) => setEditForm({ ...editForm, tipoTarjeta: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          {TIPOS_TARJETA.map((tp) => (
            <option key={tp} value={tp}>{tp}</option>
          ))}
        </select>
        <select
          value={editForm.estado}
          onChange={(e) => setEditForm({ ...editForm, estado: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          {ESTADOS.map((e) => (
            <option key={e} value={e}>{e}</option>
          ))}
        </select>
      </div>
      <div style={{ marginBottom: 10, padding: 12, borderRadius: 10, border: "1px solid var(--line)", background: "var(--paper)", display: "flex", flexDirection: "column", gap: 10 }}>
        {(() => {
          const entidadEdit = entidades.find((e) => e.docId === editForm.entidadId) || null;
          return (
            <>
              <div style={{ display: "flex", justifyContent: "center" }}>
                <CardVisual
                  entidades={entidades}
                  tarjeta={{
                    ...editForm,
                    entidadName: entidadEdit?.name || "",
                    entidadLogoUrl: entidadEdit?.logoUrl || "",
                    saldoActual: parseFloat(editForm.saldoActual) || null,
                    saldoActualUSD: editForm.tieneMonedaSecundaria ? parseFloat(editForm.saldoActualUSD) || null : null,
                  }}
                />
              </div>
              {editForm.imagenFrente && (
                <div style={{ display: "flex", justifyContent: "center" }}>
                  <button
                    type="button"
                    onClick={() => setEditForm((prev) => ({ ...prev, imagenFrente: "" }))}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "5px 10px",
                      fontSize: 11.5,
                      fontWeight: 600,
                      borderRadius: 7,
                      border: "1px solid var(--line)",
                      background: "var(--card)",
                      color: "var(--ink)",
                      cursor: "pointer",
                    }}
                  >
                    <Palette size={12} /> Quitar foto y usar diseño emulado
                  </button>
                </div>
              )}
              <TarjetaDisenoPicker
                color={editForm.color}
                marca={editForm.marca}
                logoPosicion={editForm.logoPosicion || "top-left"}
                entidad={entidadEdit}
                entidadName={entidadEdit?.name || ""}
                marcas={MARCAS}
                onChangeColor={(color) => setEditForm((prev) => ({ ...prev, color, imagenFrente: "" }))}
                onChangeMarca={(marca) => setEditForm((prev) => ({ ...prev, marca }))}
                onChangeLogoPosicion={(logoPosicion) => setEditForm((prev) => ({ ...prev, logoPosicion, imagenFrente: "" }))}
              />
            </>
          );
        })()}
      </div>
      {editForm.tipoTarjeta === "Crédito" && (
        <>
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              placeholder="Límite de crédito"
              value={editForm.limiteCredito}
              onChange={(e) => setEditForm({ ...editForm, limiteCredito: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              placeholder="Tasa interés %"
              value={editForm.tasaInteres}
              onChange={(e) => setEditForm({ ...editForm, tasaInteres: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              placeholder="Pago mínimo"
              value={editForm.pagoMinimo}
              onChange={(e) => setEditForm({ ...editForm, pagoMinimo: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
          <div style={{ marginBottom: 8 }}>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              placeholder="Saldo actual (lo que debes hoy, opcional)"
              value={editForm.saldoActual}
              onChange={(e) => setEditForm({ ...editForm, saldoActual: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>

          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8, cursor: "pointer" }}>
            <span style={{ fontSize: 12.5 }}>Esta tarjeta también tiene saldo en USD</span>
            <Switch
              checked={editForm.tieneMonedaSecundaria}
              onChange={() => setEditForm({ ...editForm, tieneMonedaSecundaria: !editForm.tieneMonedaSecundaria })}
            />
          </label>

          {editForm.tieneMonedaSecundaria && (
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: 10, marginBottom: 8 }}>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>Saldo en USD</div>
              <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Límite (USD)"
                  value={editForm.limiteCreditoUSD}
                  onChange={(e) => setEditForm({ ...editForm, limiteCreditoUSD: e.target.value })}
                  style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Pago mínimo (USD)"
                  value={editForm.pagoMinimoUSD}
                  onChange={(e) => setEditForm({ ...editForm, pagoMinimoUSD: e.target.value })}
                  style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
              </div>
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="Saldo actual (USD)"
                value={editForm.saldoActualUSD}
                onChange={(e) => setEditForm({ ...editForm, saldoActualUSD: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
            </div>
          )}

          <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: 10, marginBottom: 8 }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>
              Interés y mora por atraso
            </div>
            <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="TAE %"
                value={editForm.tasaTAE}
                onChange={(e) => setEditForm({ ...editForm, tasaTAE: e.target.value })}
                style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="Mora RD$ (opcional)"
                value={editForm.montoMora}
                onChange={(e) => setEditForm({ ...editForm, montoMora: e.target.value })}
                style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
              <input
                className="despensa-mono"
                type="number"
                step="1"
                min="0"
                placeholder="Días de gracia"
                value={editForm.diasGracia}
                onChange={(e) => setEditForm({ ...editForm, diasGracia: e.target.value })}
                style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
            </div>
          </div>

          <div style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>
              Vencimiento del plástico (se refleja en el Calendario)
            </div>
            <input
              className="despensa-mono"
              type="month"
              value={editForm.fechaVencimientoPlastico}
              onChange={(e) => setEditForm({ ...editForm, fechaVencimientoPlastico: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
          <CategoriasToggleList f={editForm} setF={setEditForm} categoriasGasto={categoriasGasto} />
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <input
              className="despensa-mono"
              type="number"
              min="1"
              max="31"
              placeholder="Día de corte"
              value={editForm.fechaCorte}
              onChange={(e) => setEditForm({ ...editForm, fechaCorte: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              className="despensa-mono"
              type="number"
              min="1"
              max="31"
              placeholder="Día de pago"
              value={editForm.fechaPago}
              onChange={(e) => setEditForm({ ...editForm, fechaPago: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
        </>
      )}
      <input
        placeholder="Notas (opcional)"
        value={editForm.notas}
        onChange={(e) => setEditForm({ ...editForm, notas: e.target.value })}
        style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 10 }}
      />
      {(() => {
        const orig = tarjetas.find((card) => card.id === editingId);
        const linked = orig ? findBankItemsForTarjeta(orig, bankBalances?.items || []) : [];
        if (linked.length === 0) return null;
        return (
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--sage)", fontWeight: 600, marginBottom: 10 }}>
            <Landmark size={12} />
            Enlazada con Balances Banco Popular: al guardar, el saldo se actualizará en ambos módulos.
          </div>
        );
      })()}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={saveEdit}
          disabled={editSaving}
          style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", fontSize: 13, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: editSaving ? "not-allowed" : "pointer" }}
        >
          <Check size={14} /> {editSaving ? "Guardando…" : "Guardar cambios"}
        </button>
        <button
          onClick={cancelEdit}
          style={{ padding: "7px 14px", fontSize: 13, fontWeight: 500, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer" }}
        >
          Cancelar
        </button>
      </div>
      {editError && <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>{editError}</div>}
    </div>
  );

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <button
          onClick={() => setShowForm((s) => !s)}
          disabled={!showForm && entidades.length === 0}
          title={entidades.length === 0 ? "Primero registra una entidad en la sección Entidades" : undefined}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            fontSize: 13,
            fontWeight: 500,
            background: !showForm && entidades.length === 0 ? "var(--line)" : "var(--ink)",
            color: "var(--paper)",
            border: "none",
            borderRadius: 8,
            cursor: !showForm && entidades.length === 0 ? "not-allowed" : "pointer",
          }}
        >
          {showForm ? <X size={14} /> : <Plus size={14} />}
          {showForm ? "Cancelar" : "Agregar tarjeta"}
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            onClick={() => setVistaApilada((v) => !v)}
            title={vistaApilada ? "Volver al listado" : "Ver tarjetas apiladas"}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 11px",
              fontSize: 12,
              fontWeight: 600,
              background: vistaApilada ? "var(--sage-bg)" : "var(--card)",
              color: vistaApilada ? "var(--sage)" : "var(--ink)",
              border: `1px solid ${vistaApilada ? "var(--sage)" : "var(--line)"}`,
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            {vistaApilada ? <List size={13} /> : <Layers size={13} />}
            {vistaApilada ? "Salir de apiladas" : "Apiladas"}
          </button>
          <CrudViewToggle mode={vistaApilada ? "" : vistaModo} onChange={cambiarVistaModo} />
        </div>
      </div>

      {entidades.length === 0 && !showForm && (
        <div style={{ fontSize: 12, color: "var(--ink-soft)", marginBottom: 12 }}>
          Primero registra al menos una entidad (banco emisor) en la sección Entidades.
        </div>
      )}

      {liquidezCfg.activo && ciclosLiquidez.length > 0 && !showForm && (
        <div
          style={{
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 12,
            padding: "13px 14px",
            marginBottom: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <ShieldCheck size={15} style={{ color: "var(--sage)", flexShrink: 0 }} />
              <span className="despensa-tab-font" style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
                Control de liquidez entre quincenas
              </span>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate("configuracion")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "4px 9px",
                  fontSize: 11,
                  fontWeight: 600,
                  background: "var(--paper)",
                  color: "var(--ink-soft)",
                  border: "1px solid var(--line)",
                  borderRadius: 7,
                  cursor: "pointer",
                }}
              >
                <Settings size={11} /> Configurar
              </button>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {ciclosLiquidez.map((ciclo) => {
              const colorEstado =
                ciclo.nivel === "critico"
                  ? "var(--stamp)"
                  : ciclo.nivel === "alerta"
                    ? "var(--amber)"
                    : "var(--sage)";
              const bgEstado =
                ciclo.nivel === "critico"
                  ? "var(--stamp-bg)"
                  : ciclo.nivel === "alerta"
                    ? "var(--amber-bg)"
                    : "var(--sage-bg)";
              const pctBarra = Math.min(100, Math.max(0, ciclo.porcentajeUso));
              const nombresTarjetas = (ciclo.tarjetas || [])
                .map((t) => `${t.nombre}${t.ultimos4 ? ` ••••${t.ultimos4}` : ""}`)
                .join(", ");

              return (
                <div
                  key={ciclo.periodoKey}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 10,
                    background: "var(--paper)",
                    border: `1px solid ${ciclo.nivel === "critico" ? "var(--stamp)" : "var(--line-soft)"}`,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>
                        {ciclo.esCicloCerradoPendiente
                          ? `Corte pendiente · Pago ${ciclo.fechaPagoCorta}`
                          : `Consumos de hoy → Pago ${ciclo.fechaPagoCorta}`}
                        <span style={{ fontWeight: 500, color: "var(--ink-soft)" }}> ({ciclo.periodoLabel})</span>
                      </div>
                      {nombresTarjetas && (
                        <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
                          {nombresTarjetas}
                        </div>
                      )}
                    </div>
                    <span
                      className="despensa-mono"
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "3px 8px",
                        borderRadius: 6,
                        background: bgEstado,
                        color: colorEstado,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {ciclo.sinDatosIngreso
                        ? "Registra tu ingreso"
                        : ciclo.excedeTecho
                          ? `Excede por ${formatMoney(ciclo.excesoProyectado)}`
                          : `Margen libre: ${formatMoney(ciclo.margenDisponibleActual)}`}
                    </span>
                  </div>

                  {!ciclo.sinDatosIngreso && (
                    <>
                      <div style={{ height: 7, borderRadius: 99, background: "var(--line-soft)", overflow: "hidden", marginBottom: 8 }}>
                        <div
                          style={{
                            width: `${pctBarra}%`,
                            height: "100%",
                            background: colorEstado,
                            borderRadius: 99,
                            transition: "width 0.25s ease",
                          }}
                        />
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(115px, 1fr))", gap: 8, fontSize: 11 }}>
                        <div>
                          <div style={{ color: "var(--ink-soft)" }}>Ingreso {ciclo.periodoLabel}</div>
                          <div className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)", marginTop: 1 }}>
                            {formatMoney(ciclo.ingresoQuincena)}
                          </div>
                        </div>
                        <div>
                          <div style={{ color: "var(--ink-soft)" }} title={ciclo.etiquetaReserva}>
                            Reservado efectivo
                          </div>
                          <div className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)", marginTop: 1 }}>
                            {formatMoney(ciclo.reservaEfectivo)}
                          </div>
                        </div>
                        <div>
                          <div style={{ color: "var(--ink-soft)" }}>Techo seguro TC</div>
                          <div className="despensa-mono" style={{ fontWeight: 700, color: "var(--sage)", marginTop: 1 }}>
                            {formatMoney(ciclo.techoSeguroTarjetas)}
                          </div>
                        </div>
                        <div>
                          <div style={{ color: "var(--ink-soft)" }}>Acumulado TC ({ciclo.porcentajeUso}%)</div>
                          <div className="despensa-mono" style={{ fontWeight: 700, color: colorEstado, marginTop: 1 }}>
                            {formatMoney(ciclo.consumidoTarjetasQuincena)}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showForm && (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr 0.7fr", gap: 8, marginBottom: 8 }}>
            <input
              autoFocus
              placeholder="Nombre, ej. Visa Platinum"
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <select
              value={form.entidadId}
              onChange={(e) => setForm({ ...form, entidadId: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              <option value="">Entidad emisora…</option>
              {entidades.map((e) => (
                <option key={e.docId} value={e.docId}>{e.name}</option>
              ))}
            </select>
            <input
              className="despensa-mono"
              placeholder="****1234"
              maxLength={4}
              value={form.ultimos4}
              onChange={(e) => setForm({ ...form, ultimos4: e.target.value.replace(/\D/g, "") })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <select
              value={form.tipoTarjeta}
              onChange={(e) => setForm({ ...form, tipoTarjeta: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              {TIPOS_TARJETA.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <select
              value={form.estado}
              onChange={(e) => setForm({ ...form, estado: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              {ESTADOS.map((e) => (
                <option key={e} value={e}>{e}</option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: 10, padding: 12, borderRadius: 10, border: "1px solid var(--line)", background: "var(--paper)", display: "flex", flexDirection: "column", gap: 10 }}>
            {(() => {
              const entidadForm = entidades.find((e) => e.docId === form.entidadId) || null;
              return (
                <>
                  <div style={{ display: "flex", justifyContent: "center" }}>
                    <CardVisual
                      entidades={entidades}
                      tarjeta={{
                        ...form,
                        entidadName: entidadForm?.name || "",
                        entidadLogoUrl: entidadForm?.logoUrl || "",
                        saldoActual: parseFloat(form.saldoActual) || null,
                        saldoActualUSD: form.tieneMonedaSecundaria ? parseFloat(form.saldoActualUSD) || null : null,
                      }}
                    />
                  </div>
                  <TarjetaDisenoPicker
                    color={form.color}
                    marca={form.marca}
                    logoPosicion={form.logoPosicion || "top-left"}
                    entidad={entidadForm}
                    entidadName={entidadForm?.name || ""}
                    marcas={MARCAS}
                    onChangeColor={(color) => setForm((prev) => ({ ...prev, color, imagenFrente: "" }))}
                    onChangeMarca={(marca) => setForm((prev) => ({ ...prev, marca }))}
                    onChangeLogoPosicion={(logoPosicion) => setForm((prev) => ({ ...prev, logoPosicion, imagenFrente: "" }))}
                  />
                </>
              );
            })()}
          </div>

          {form.tipoTarjeta === "Crédito" && (
            <>
              <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Límite de crédito"
                  value={form.limiteCredito}
                  onChange={(e) => setForm({ ...form, limiteCredito: e.target.value })}
                  style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Tasa interés %"
                  value={form.tasaInteres}
                  onChange={(e) => setForm({ ...form, tasaInteres: e.target.value })}
                  style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Pago mínimo"
                  value={form.pagoMinimo}
                  onChange={(e) => setForm({ ...form, pagoMinimo: e.target.value })}
                  style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
              </div>

              <div style={{ marginBottom: 8 }}>
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Saldo actual (lo que debes hoy, opcional)"
                  value={form.saldoActual}
                  onChange={(e) => setForm({ ...form, saldoActual: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
              </div>

              <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8, cursor: "pointer" }}>
                <span style={{ fontSize: 12.5 }}>Esta tarjeta también tiene saldo en USD</span>
                <Switch checked={form.tieneMonedaSecundaria} onChange={() => setForm({ ...form, tieneMonedaSecundaria: !form.tieneMonedaSecundaria })} />
              </label>

              {form.tieneMonedaSecundaria && (
                <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: 10, marginBottom: 8 }}>
                  <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>Saldo en USD</div>
                  <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                    <input
                      className="despensa-mono"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Límite (USD)"
                      value={form.limiteCreditoUSD}
                      onChange={(e) => setForm({ ...form, limiteCreditoUSD: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                    />
                    <input
                      className="despensa-mono"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Pago mínimo (USD)"
                      value={form.pagoMinimoUSD}
                      onChange={(e) => setForm({ ...form, pagoMinimoUSD: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                    />
                  </div>
                  <input
                    className="despensa-mono"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Saldo actual (USD)"
                    value={form.saldoActualUSD}
                    onChange={(e) => setForm({ ...form, saldoActualUSD: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                  />
                </div>
              )}

              <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: 10, marginBottom: 8 }}>
                <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>
                  Interés y mora por atraso (si no pagas dentro del plazo de gracia, se suma automáticamente al saldo)
                </div>
                <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                  <input
                    className="despensa-mono"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="TAE %"
                    value={form.tasaTAE}
                    onChange={(e) => setForm({ ...form, tasaTAE: e.target.value })}
                    style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                  />
                  <input
                    className="despensa-mono"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Mora RD$ (opcional)"
                    value={form.montoMora}
                    onChange={(e) => setForm({ ...form, montoMora: e.target.value })}
                    style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                  />
                  <input
                    className="despensa-mono"
                    type="number"
                    step="1"
                    min="0"
                    placeholder="Días de gracia"
                    value={form.diasGracia}
                    onChange={(e) => setForm({ ...form, diasGracia: e.target.value })}
                    style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>
                  Vencimiento del plástico (se refleja en el Calendario)
                </div>
                <input
                  className="despensa-mono"
                  type="month"
                  value={form.fechaVencimientoPlastico}
                  onChange={(e) => setForm({ ...form, fechaVencimientoPlastico: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
              </div>

              <CategoriasToggleList f={form} setF={setForm} categoriasGasto={categoriasGasto} />
              <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                <input
                  className="despensa-mono"
                  type="number"
                  step="1"
                  min="1"
                  max="31"
                  placeholder="Día de corte"
                  value={form.fechaCorte}
                  onChange={(e) => setForm({ ...form, fechaCorte: e.target.value })}
                  style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
                <input
                  className="despensa-mono"
                  type="number"
                  step="1"
                  min="1"
                  max="31"
                  placeholder="Día de pago"
                  value={form.fechaPago}
                  onChange={(e) => setForm({ ...form, fechaPago: e.target.value })}
                  style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
              </div>
            </>
          )}

          <input
            placeholder="Notas (opcional)"
            value={form.notas}
            onChange={(e) => setForm({ ...form, notas: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 10 }}
          />

          <button
            onClick={handleAdd}
            disabled={saving}
            style={{
              padding: "7px 16px",
              fontSize: 13,
              fontWeight: 500,
              background: "var(--sage)",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: saving ? "not-allowed" : "pointer",
            }}
          >
            {saving ? "Guardando…" : "Guardar tarjeta"}
          </button>
          {formError && (
            <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>{formError}</div>
          )}
        </div>
      )}

      {tarjetas.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          Todavía no registraste ninguna tarjeta de crédito.
        </div>
      ) : vistaApilada ? (
        <div style={{ padding: "10px 0 30px" }}>
          <TarjetasApiladas tarjetas={tarjetas} entidades={entidades} onTapFrente={(t) => startEdit(t)} />
          <div style={{ textAlign: "center", fontSize: 11, color: "var(--ink-soft)", marginTop: 20 }}>
            Arrastra la tarjeta de enfrente hacia abajo para pasar a la siguiente · Tócala para editarla
          </div>
        </div>
      ) : !isMobile && vistaModo === "tabla" ? (
        <CrudTable
          rows={tarjetas}
          columns={[
            {
              key: "no",
              label: "No.",
              mono: true,
              render: (_t, idx) => <span style={{ color: "var(--ink-soft)", fontWeight: 600 }}>{idx + 1}</span>,
            },
            {
              key: "tarjeta",
              label: "Tarjeta / Banco",
              wrap: true,
              render: (t) => {
                const c = COLORES[t.color] || COLORES.azul;
                return (
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setTarjetaImagenModal(t);
                      }}
                      title="Cambiar diseño de la tarjeta"
                      style={{
                        width: 34,
                        height: 22,
                        borderRadius: 4,
                        background: c.bg,
                        flexShrink: 0,
                        border: "1px solid rgba(0,0,0,0.16)",
                        padding: 0,
                        overflow: "hidden",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: c.text,
                      }}
                    >
                      {t.imagenFrente ? (
                        <img
                          src={t.imagenFrente}
                          alt={t.nombre}
                          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                        />
                      ) : (
                        <Palette size={11} style={{ opacity: 0.85 }} />
                      )}
                    </button>
                    <div>
                      <div style={{ fontWeight: 600, color: "var(--ink)" }}>
                        {t.nombre}{t.ultimos4 ? <span className="despensa-mono" style={{ fontSize: 11.5, color: "var(--ink-soft)", fontWeight: 500 }}> ·•••{t.ultimos4}</span> : ""}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>{t.entidadName || "Entidad no especificada"}</div>
                    </div>
                  </div>
                );
              },
            },
            {
              key: "tipo",
              label: "Tipo / Marca",
              render: (t) => (
                <div>
                  <span style={{ fontWeight: 500 }}>{t.tipoTarjeta || "Crédito"}</span>
                  {t.marca && <span style={{ fontSize: 11, color: "var(--ink-soft)" }}> · {t.marca}</span>}
                </div>
              ),
            },
            {
              key: "limite",
              label: "Límite",
              align: "right",
              mono: true,
              render: (t) => ((t.tipoTarjeta || "Crédito") === "Crédito" && t.limiteCredito != null ? formatMoney(t.limiteCredito) : "—"),
            },
            {
              key: "saldo",
              label: "Saldo actual",
              align: "right",
              mono: true,
              render: (t) => {
                if ((t.tipoTarjeta || "Crédito") !== "Crédito") return <span style={{ color: "var(--ink-soft)" }}>Débito</span>;
                return (
                  <div>
                    <div style={{ fontWeight: 700, color: (Number(t.saldoActual) || 0) > 0 ? "var(--stamp)" : "var(--ink)" }}>
                      {t.saldoActual != null ? formatMoney(t.saldoActual) : "—"}
                      {t.saldoActual != null && (
                        <AumentoPctInline actual={t.saldoActual} anterior={t.saldoAnterior} prefijo="RD$" color="var(--stamp)" />
                      )}
                    </div>
                    {t.tieneMonedaSecundaria && t.saldoActualUSD != null && (
                      <div style={{ fontSize: 10.5, color: "var(--stamp)" }}>
                        US${Number(t.saldoActualUSD).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        <AumentoPctInline actual={t.saldoActualUSD} anterior={t.saldoAnteriorUSD} prefijo="US$" color="var(--stamp)" />
                      </div>
                    )}
                    {(asignacionesPorTarjeta[t.id] || []).length > 0 && (
                      <div style={{ fontSize: 10, color: "var(--sage)", fontFamily: "inherit", fontWeight: 600, marginTop: 2 }}>
                        Planificado:{" "}
                        {formatMoney(asignacionesPorTarjeta[t.id].reduce((s, a) => s + (Number(a.montoDOP) || 0), 0))}
                      </div>
                    )}
                  </div>
                );
              },
            },
            {
              key: "pagoMin",
              label: "Pago mín.",
              align: "right",
              mono: true,
              render: (t) => ((t.tipoTarjeta || "Crédito") === "Crédito" && t.pagoMinimo != null ? formatMoney(t.pagoMinimo) : "—"),
            },
            {
              key: "fechas",
              label: "Corte / Pago",
              align: "center",
              mono: true,
              render: (t) => ((t.tipoTarjeta || "Crédito") === "Crédito" && (t.fechaCorte || t.fechaPago) ? `${t.fechaCorte || "—"} / ${t.fechaPago || "—"}` : "—"),
            },
            {
              key: "estado",
              label: "Estado",
              align: "center",
              render: (t) => <EstadoBadge estado={t.estado} onChange={(estado) => updateTarjetaEstado(t.id, estado)} />,
            },
          ]}
          onEdit={(t) => startEdit(t)}
          onDelete={async (t) => {
            if (await confirm("¿Eliminar esta tarjeta?")) deleteTarjeta(t.id);
          }}
          isRowExpanded={(t) => editingId === t.id}
          renderExpandedRow={() => renderEditForm()}
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {tarjetas.map((t) => (
            <div key={t.id} data-record-id={t.id} style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "12px 14px" }}>
              {editingId === t.id ? (
                renderEditForm()
              ) : (
                <>
                  <div style={{ display: "flex", gap: 14, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 12 }}>
                    <CardVisual tarjeta={t} entidades={entidades} />
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 14, fontWeight: 500 }}>{t.nombre}</span>
                        <span
                          className="despensa-tab-font"
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            padding: "1px 8px",
                            borderRadius: 20,
                            background: (t.tipoTarjeta || "Crédito") === "Crédito" ? "var(--sage-bg)" : "var(--line-soft)",
                            color: (t.tipoTarjeta || "Crédito") === "Crédito" ? "var(--sage)" : "var(--ink-soft)",
                          }}
                        >
                          {t.tipoTarjeta || "Crédito"}
                        </span>
                        <EstadoBadge estado={t.estado} onChange={(estado) => updateTarjetaEstado(t.id, estado)} />
                        {findBankItemsForTarjeta(t, bankBalances?.items || []).length > 0 && (
                          <span
                            className="despensa-tab-font"
                            title="Sincronizada bidireccionalmente con Balances Banco Popular"
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              fontSize: 10.5,
                              fontWeight: 600,
                              padding: "1px 8px",
                              borderRadius: 20,
                              background: "var(--sage-bg)",
                              color: "var(--sage)",
                              border: "1px solid rgba(16, 185, 129, 0.25)",
                            }}
                          >
                            <Landmark size={10} /> Enlazada · Balances Popular
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 3, display: "flex", alignItems: "center", gap: 5 }}>
                        <Landmark size={11} />
                        {t.entidadName || "Entidad no especificada"}
                      </div>
                      <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                        <button
                          type="button"
                          onClick={() => setTarjetaImagenModal(t)}
                          title="Cambiar diseño o color de la tarjeta"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 5,
                            height: 28,
                            padding: "0 9px",
                            background: "var(--paper)",
                            color: "var(--ink-soft)",
                            border: "1px solid var(--line)",
                            borderRadius: 6,
                            fontSize: 11.5,
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          <Palette size={13} /> Diseño
                        </button>
                        <button
                          onClick={() => startEdit(t)}
                          title="Editar tarjeta"
                          style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "var(--paper)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 6, cursor: "pointer" }}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={async () => {
                            if (await confirm("¿Eliminar esta tarjeta?")) deleteTarjeta(t.id);
                          }}
                          title="Eliminar tarjeta"
                          style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "var(--paper)", color: "var(--stamp)", border: "1px solid var(--line)", borderRadius: 6, cursor: "pointer" }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>

                  {(t.tipoTarjeta || "Crédito") === "Crédito" ? (
                    <>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(100px, 1fr))", gap: 10 }}>
                        <Field
                          label="Límite de crédito"
                          value={t.limiteCredito != null ? formatMoney(t.limiteCredito) : "—"}
                          tooltip="Techo máximo autorizado por el banco en moneda local (RD$). Mantiene la utilización saludable cuando consumes por debajo del 30%."
                        />
                        <Field
                          label={t.tieneMonedaSecundaria ? "Saldo RD$" : "Saldo actual"}
                          value={
                            t.saldoActual != null ? (
                              <span style={{ color: "var(--stamp)" }}>
                                {formatMoney(t.saldoActual)}
                                <AumentoPctInline actual={t.saldoActual} anterior={t.saldoAnterior} prefijo="RD$" color="var(--stamp)" />
                              </span>
                            ) : "—"
                          }
                          tooltip="Deuda total acumulada al momento en moneda local."
                        />
                        {t.tieneMonedaSecundaria && (
                          <Field
                            label="Saldo US$"
                            value={
                              t.saldoActualUSD != null ? (
                                <span style={{ color: "var(--stamp)" }}>
                                  US${Number(t.saldoActualUSD).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  <AumentoPctInline actual={t.saldoActualUSD} anterior={t.saldoAnteriorUSD} prefijo="US$" color="var(--stamp)" />
                                </span>
                              ) : "—"
                            }
                            tooltip="Saldo pendiente expresado en dólares estadounidenses (US$)."
                          />
                        )}
                        <Field
                          label="Pago mínimo"
                          value={t.pagoMinimo != null ? formatMoney(t.pagoMinimo) : "—"}
                          tooltip="Monto mínimo exigido por el banco antes de la fecha límite para evitar mora. Se incluye en tu nivel de endeudamiento."
                        />
                        <Field
                          label="Tasa interés"
                          value={t.tasaInteres != null ? `${t.tasaInteres}%` : "—"}
                          tooltip="Tasa de interés aplicada al saldo financiado cuando no pagas el total al corte."
                        />
                        <Field
                          label="Corte / Pago"
                          value={t.fechaCorte || t.fechaPago ? `${t.fechaCorte || "—"} / ${t.fechaPago || "—"}` : "—"}
                          tooltip="Día del mes en que cierra tu estado de cuenta (Corte) y día límite para pagar sin generar recargos (Pago)."
                        />
                      </div>

                      {t.limiteCredito != null && t.limiteCredito > 0 && (() => {
                        const movConsumo = Math.max((compradoPorTarjeta[t.id] || 0) - (pagadoPorTarjeta[t.id] || 0), 0);
                        const consumido = t.saldoActual != null ? Number(t.saldoActual) : movConsumo;
                        const disponible = t.limiteCredito - consumido;
                        const excedido = disponible < 0;
                        const pct = Math.min(100, Math.round((consumido / t.limiteCredito) * 100));
                        const barColor = excedido || pct >= 90 ? "var(--stamp)" : pct >= 60 ? "var(--amber)" : "var(--sage)";
                        return (
                          <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                              <span style={{ fontSize: 10, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", display: "inline-flex", alignItems: "center", gap: 5 }}>
                                Nivel de consumo (RD$)
                                <InfoTooltip
                                  variant="inline"
                                  size={14}
                                  title="Utilización del límite (RD$)"
                                  content="Porcentaje utilizado de tu límite de crédito en pesos. Mantenerlo bajo 30% favorece tu historial crediticio; sobre 60% entra en zona de alerta."
                                  formula="% Uso = (Saldo consumido ÷ Límite) × 100"
                                />
                              </span>
                              <span className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 600, color: barColor }}>
                                {pct}% · {formatMoney(consumido)}
                              </span>
                            </div>
                            <div style={{ height: 5, borderRadius: 4, background: "var(--line-soft)", overflow: "hidden" }}>
                              <div style={{ height: "100%", width: `${Math.min(100, Math.max(0, pct))}%`, background: barColor, borderRadius: 4 }} />
                            </div>
                            <div style={{ fontSize: 10.5, color: excedido ? "var(--stamp)" : "var(--ink-soft)", marginTop: 4 }}>
                              {excedido
                                ? `Sobre límite base: RD$ -${Math.abs(disponible).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                : `Disponible: ${formatMoney(disponible)}`}
                              {t.disponibleConSobregiro != null && ` · Disp. c/sobregiro: RD$${Number(t.disponibleConSobregiro).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                              {t.balanceAlCorte != null && ` · Al corte: RD$${Number(t.balanceAlCorte).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                              {t.cuotasVencidas != null && ` · Vencidas: ${Number(t.cuotasVencidas)}`}
                            </div>
                          </div>
                        );
                      })()}

                      {t.tieneMonedaSecundaria && (t.saldoActualUSD != null || (t.limiteCreditoUSD != null && t.limiteCreditoUSD > 0)) && (() => {
                        const saldoUSD = Number(t.saldoActualUSD) || 0;
                        const limiteUSD = Number(t.limiteCreditoUSD) || 0;
                        const pctUSD = limiteUSD > 0 ? Math.min(100, Math.round((saldoUSD / limiteUSD) * 100)) : null;
                        const excedidoUSD = limiteUSD > 0 && saldoUSD > limiteUSD;
                        const barColorUSD = pctUSD != null && (excedidoUSD ? "var(--stamp)" : pctUSD >= 90 ? "var(--stamp)" : pctUSD >= 60 ? "var(--amber)" : "var(--sage)");
                        const disponibleUSD = limiteUSD > 0 ? limiteUSD - saldoUSD : null;
                        return (
                          <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                              <span style={{ fontSize: 10, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", display: "inline-flex", alignItems: "center", gap: 5 }}>
                                Balance en Dólares (US$)
                                <InfoTooltip
                                  variant="inline"
                                  size={14}
                                  title="Consumo en Dólares (US$)"
                                  content="Proporción consumida sobre el sublímite o balance en dólares de la tarjeta y su disponible restante."
                                />
                              </span>
                              <span className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 600, color: barColorUSD || "var(--stamp)" }}>
                                {pctUSD != null ? `${pctUSD}% · ` : ""}US${saldoUSD.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                            </div>
                            {pctUSD != null && (
                              <div style={{ height: 5, borderRadius: 4, background: "var(--line-soft)", overflow: "hidden" }}>
                                <div style={{ height: "100%", width: `${pctUSD}%`, background: barColorUSD, borderRadius: 4 }} />
                              </div>
                            )}
                            <div style={{ fontSize: 10.5, color: excedidoUSD ? "var(--stamp)" : "var(--ink-soft)", marginTop: 4 }}>
                              {disponibleUSD != null && (
                                disponibleUSD < 0
                                  ? `Sobregiro: US$ -${Math.abs(disponibleUSD).toLocaleString("es", { minimumFractionDigits: 2 })}`
                                  : `Disponible: US$${disponibleUSD.toLocaleString("es", { minimumFractionDigits: 2 })}`
                              )}
                              {t.disponibleConSobregiroUSD != null && ` · Disp. c/sobregiro: US$${Number(t.disponibleConSobregiroUSD).toLocaleString("es", { minimumFractionDigits: 2 })}`}
                              {t.balanceAlCorteUSD != null && ` · Al corte: US$${Number(t.balanceAlCorteUSD).toLocaleString("es", { minimumFractionDigits: 2 })}`}
                              {t.pagoMinimoUSD != null && ` · Pago mínimo: US$${Number(t.pagoMinimoUSD).toLocaleString("es", { minimumFractionDigits: 2 })}`}
                              {t.cuotasVencidasUSD != null && ` · Vencidas: ${Number(t.cuotasVencidasUSD)}`}
                            </div>
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>Tarjeta de débito · no acumula deuda ni intereses.</div>
                  )}

                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
                    <Field label="Total pagado (histórico)" value={<span style={{ color: "var(--sage)" }}>{formatMoney(pagadoPorTarjeta[t.id] || 0)}</span>} />
                  </div>

                  {(asignacionesPorTarjeta[t.id] || []).length > 0 && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: "7px 10px",
                        borderRadius: 8,
                        background: "var(--sage-bg)",
                        border: "1px solid rgba(16, 185, 129, 0.3)",
                        fontSize: 11.5,
                        color: "var(--ink)",
                      }}
                    >
                      <strong style={{ color: "var(--sage)" }}>Abono planificado con ingresos extraordinarios:</strong>{" "}
                      {asignacionesPorTarjeta[t.id]
                        .map(
                          (a) =>
                            `${a.eventoTipo || "Extra"} (${a.fechaEtiqueta || a.fechaEvento}): ${formatMoney(a.montoDOP)}${
                              a.moneda === "USD" ? ` (US$${Number(a.montoOriginal).toFixed(2)})` : ""
                            }`
                        )
                        .join(" · ")}
                    </div>
                  )}

                  {t.notas && (
                    <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 8, borderTop: "1px solid var(--line-soft)", paddingTop: 8 }}>
                      {t.notas}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {tarjetaImagenModal && (
        <TarjetaImagenModal
          tarjeta={tarjetaImagenModal}
          entidades={entidades}
          onClose={() => setTarjetaImagenModal(null)}
        />
      )}
    </div>
  );
}

function Field({ label, value, tooltip, tooltipFormula }) {
  const inner = (
    <div>
      <div style={{ fontSize: 10, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
        <span className={tooltip ? "despensa-concept-hint" : undefined}>{label}</span>
      </div>
      <div className="despensa-mono" style={{ fontSize: 13, marginTop: 2 }}>{value}</div>
    </div>
  );
  if (!tooltip) return inner;
  return (
    <AppTooltip as="div" fullWidth title={label} content={tooltip} formula={tooltipFormula} placement="top">
      {inner}
    </AppTooltip>
  );
}

function EstadoBadge({ estado, onChange }) {
  const colors = {
    Activa: { bg: "var(--sage-bg)", color: "var(--sage)" },
    Bloqueada: { bg: "var(--stamp-bg)", color: "var(--stamp)" },
    Cancelada: { bg: "var(--line-soft)", color: "var(--ink-soft)" },
  };
  const c = colors[estado] || colors.Activa;
  return (
    <select
      value={estado}
      onChange={(e) => onChange(e.target.value)}
      style={{ fontSize: 11, fontWeight: 500, padding: "2px 6px", borderRadius: 20, border: "none", background: c.bg, color: c.color, cursor: "pointer" }}
    >
      {ESTADOS.map((e) => (
        <option key={e} value={e}>{e}</option>
      ))}
    </select>
  );
}
