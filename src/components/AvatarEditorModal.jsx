import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, RotateCcw, Shuffle, X } from "lucide-react";
import {
  ACCESSORY_STYLES,
  BEARD_STYLES,
  BG_COLORS,
  DEFAULT_AVATAR_CONFIG,
  EYEBROW_STYLES,
  EYE_COLORS,
  EYE_STYLES,
  GLASSES_STYLES,
  HAIR_COLORS,
  HAIR_STYLES,
  MOUTH_STYLES,
  OUTFIT_COLORS,
  OUTFIT_STYLES,
  SKIN_TONES,
  generarAvatarAleatorio,
  normalizarAvatarConfig,
} from "../lib/avatarConfig";
import { savePerfilPersonal } from "../lib/db";
import UserAvatar, { syncUserAvatarLocal } from "./UserAvatar.jsx";

const TABS = [
  { id: "cabello", label: "Cabello" },
  { id: "ojos", label: "Ojos" },
  { id: "rostro", label: "Rostro" },
  { id: "piel", label: "Piel" },
  { id: "accesorios", label: "Accesorios" },
  { id: "estilo", label: "Estilo" },
];

function SwatchRow({ title, options, selectedId, onSelect }) {
  return (
    <div className="despensa-avedit-group">
      <div className="despensa-avedit-group-label">{title}</div>
      <div className="despensa-avedit-swatches" role="radiogroup" aria-label={title}>
        {options.map((opt) => {
          const active = selectedId === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={opt.label}
              title={opt.label}
              className={`despensa-avedit-swatch${active ? " is-active" : ""}`}
              style={{ "--swatch-color": opt.fill }}
              onClick={() => onSelect(opt.id)}
            >
              <span className="despensa-avedit-swatch-dot">
                {active && <Check size={14} strokeWidth={3} className="despensa-avedit-swatch-check" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StyleGrid({ title, field, options, draft, onSelect }) {
  return (
    <div className="despensa-avedit-group">
      <div className="despensa-avedit-group-label">{title}</div>
      <div className="despensa-avedit-grid" role="radiogroup" aria-label={title}>
        {options.map((opt) => {
          const active = draft[field] === opt.id;
          const previewCfg = { ...draft, [field]: opt.id };
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={`despensa-avedit-tile${active ? " is-active" : ""}`}
              onClick={() => onSelect(opt.id)}
            >
              <span className="despensa-avedit-tile-preview">
                <UserAvatar config={previewCfg} size={56} alt={opt.label} />
                {active && (
                  <span className="despensa-avedit-tile-check" aria-hidden="true">
                    <Check size={11} strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className="despensa-avedit-tile-label">{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function AvatarEditorModal({
  isOpen,
  initialConfig,
  onClose,
  onSaved,
}) {
  const [draft, setDraft] = useState(() =>
    normalizarAvatarConfig(initialConfig || DEFAULT_AVATAR_CONFIG)
  );
  const [activeTab, setActiveTab] = useState("cabello");
  const [saving, setSaving] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);

  useEffect(() => {
    if (!isOpen) return undefined;
    setDraft(normalizarAvatarConfig(initialConfig || DEFAULT_AVATAR_CONFIG));
    setActiveTab("cabello");
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !saving) onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, initialConfig, onClose, saving]);

  if (!isOpen || typeof document === "undefined") return null;

  const updateField = (field, value) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    setPulseKey((k) => k + 1);
  };

  const handleRandom = () => {
    setDraft(generarAvatarAleatorio());
    setPulseKey((k) => k + 1);
  };

  const handleReset = () => {
    setDraft(normalizarAvatarConfig(initialConfig || DEFAULT_AVATAR_CONFIG));
    setPulseKey((k) => k + 1);
  };

  const handleGuardar = async () => {
    const normalized = normalizarAvatarConfig(draft);
    setSaving(true);
    try {
      syncUserAvatarLocal(normalized);
      await savePerfilPersonal({ avatarConfig: normalized });
      onSaved?.(normalized);
      onClose?.();
    } catch (err) {
      console.error("Error guardando avatar:", err);
      // Aunque falle la nube temporalmente, ya quedó guardado en caché local
      onSaved?.(normalized);
      onClose?.();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="despensa-avedit-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Editar avatar"
      onClick={() => !saving && onClose?.()}
    >
      <div
        className="despensa-avedit-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <header className="despensa-avedit-header">
          <h3 className="despensa-tab-font despensa-avedit-title">Editar avatar</h3>
          <button
            type="button"
            className="despensa-avedit-close"
            onClick={() => !saving && onClose?.()}
            aria-label="Cerrar editor de avatar"
          >
            <X size={20} />
          </button>
        </header>

        {/* Cuerpo responsivo: vista previa + controles */}
        <div className="despensa-avedit-layout">
          <div className="despensa-avedit-stage">
            <div key={pulseKey} className="despensa-avedit-preview-ring">
              <UserAvatar config={draft} size={172} alt="Vista previa de tu avatar" />
            </div>
            <div className="despensa-avedit-quick-actions">
              <button
                type="button"
                className="despensa-avedit-tool-btn"
                onClick={handleRandom}
              >
                <Shuffle size={15} />
                <span>Aleatorio</span>
              </button>
              <button
                type="button"
                className="despensa-avedit-tool-btn"
                onClick={handleReset}
              >
                <RotateCcw size={15} />
                <span>Restablecer</span>
              </button>
            </div>
          </div>

          <div className="despensa-avedit-panel">
            <div
              className="despensa-avedit-tabs"
              role="tablist"
              aria-label="Categorías del avatar"
            >
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.id}
                  className={`despensa-avedit-tab${activeTab === t.id ? " is-active" : ""}`}
                  onClick={() => setActiveTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="despensa-avedit-scroll">
              {activeTab === "cabello" && (
                <>
                  <SwatchRow
                    title="Color de cabello"
                    options={HAIR_COLORS}
                    selectedId={draft.colorCabello}
                    onSelect={(v) => updateField("colorCabello", v)}
                  />
                  <StyleGrid
                    title="Estilo de cabello"
                    field="cabello"
                    options={HAIR_STYLES}
                    draft={draft}
                    onSelect={(v) => updateField("cabello", v)}
                  />
                </>
              )}

              {activeTab === "ojos" && (
                <>
                  <SwatchRow
                    title="Color de ojos"
                    options={EYE_COLORS}
                    selectedId={draft.colorOjos}
                    onSelect={(v) => updateField("colorOjos", v)}
                  />
                  <StyleGrid
                    title="Forma de ojos"
                    field="ojos"
                    options={EYE_STYLES}
                    draft={draft}
                    onSelect={(v) => updateField("ojos", v)}
                  />
                  <StyleGrid
                    title="Cejas"
                    field="cejas"
                    options={EYEBROW_STYLES}
                    draft={draft}
                    onSelect={(v) => updateField("cejas", v)}
                  />
                </>
              )}

              {activeTab === "rostro" && (
                <>
                  <StyleGrid
                    title="Expresión"
                    field="boca"
                    options={MOUTH_STYLES}
                    draft={draft}
                    onSelect={(v) => updateField("boca", v)}
                  />
                  <StyleGrid
                    title="Barba y bigote"
                    field="barba"
                    options={BEARD_STYLES}
                    draft={draft}
                    onSelect={(v) => updateField("barba", v)}
                  />
                </>
              )}

              {activeTab === "piel" && (
                <>
                  <SwatchRow
                    title="Tono de piel"
                    options={SKIN_TONES}
                    selectedId={draft.piel}
                    onSelect={(v) => updateField("piel", v)}
                  />
                  <SwatchRow
                    title="Fondo del avatar"
                    options={BG_COLORS}
                    selectedId={draft.fondo}
                    onSelect={(v) => updateField("fondo", v)}
                  />
                </>
              )}

              {activeTab === "accesorios" && (
                <>
                  <StyleGrid
                    title="Lentes"
                    field="lentes"
                    options={GLASSES_STYLES}
                    draft={draft}
                    onSelect={(v) => updateField("lentes", v)}
                  />
                  <StyleGrid
                    title="Complementos"
                    field="accesorio"
                    options={ACCESSORY_STYLES}
                    draft={draft}
                    onSelect={(v) => updateField("accesorio", v)}
                  />
                </>
              )}

              {activeTab === "estilo" && (
                <>
                  <SwatchRow
                    title="Color de prenda"
                    options={OUTFIT_COLORS}
                    selectedId={draft.colorRopa}
                    onSelect={(v) => updateField("colorRopa", v)}
                  />
                  <StyleGrid
                    title="Vestimenta"
                    field="ropa"
                    options={OUTFIT_STYLES}
                    draft={draft}
                    onSelect={(v) => updateField("ropa", v)}
                  />
                  <SwatchRow
                    title="Fondo del avatar"
                    options={BG_COLORS}
                    selectedId={draft.fondo}
                    onSelect={(v) => updateField("fondo", v)}
                  />
                </>
              )}
            </div>
          </div>
        </div>

        {/* Pie de acciones */}
        <footer className="despensa-avedit-footer">
          <button
            type="button"
            className="despensa-avedit-cancel"
            onClick={() => !saving && onClose?.()}
            disabled={saving}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="despensa-avedit-save"
            onClick={handleGuardar}
            disabled={saving}
          >
            {saving ? "Guardando…" : "Guardar avatar"}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
