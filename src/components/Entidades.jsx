import React, { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Search, X, MapPin, Phone, Pencil, Check, CreditCard, ExternalLink, Globe } from "lucide-react";
import { addEntidad, deleteEntidad, updateEntidad, addTipoEntidad } from "../lib/db";
import { confirm } from "../lib/confirm";
import { tieneTarjetaAfiliado } from "../lib/tarjetaAfiliado";
import { normalizarUrlExterna, esUrlExternaValidaOpcional, etiquetaDominioUrl } from "../lib/urlUtils";
import Pagination from "./Pagination.jsx";
import { WhatsAppIcon } from "./WhatsAppIcon.jsx";
import CrudTable, { CrudViewToggle, useIsMobile } from "./CrudTable.jsx";
import EntidadLogoBadge from "./EntidadLogoBadge.jsx";
import TarjetaAfiliadoModal from "./TarjetaAfiliadoModal.jsx";

const PAGE_SIZE = 10;

const TYPES_BASE = [
  "Banco",
  "Supermercado",
  "Farmacia",
  "Institución de gobierno",
  "Ferretería",
  "Aseguradora",
  "Puesto de Bolsa",
  "Otro",
];

const NUEVO_TIPO = "__nuevo__";

export default function Entidades({ entidades, tiposPersonalizados }) {
  const isMobile = useIsMobile();
  const TYPES = useMemo(() => {
    const personalizados = (tiposPersonalizados || []).map((t) => t.nombre);
    return [...TYPES_BASE.filter((t) => t !== "Otro"), ...personalizados, "Otro"];
  }, [tiposPersonalizados]);

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: "", type: TYPES_BASE[0], address: "", phone: "", notes: "", logoUrl: "", urlPago: "", notificarWhatsapp: true });
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [vistaModo, setVistaModo] = useState(() => {
    try {
      const saved = localStorage.getItem("smart-finance-entidades-vista");
      if (saved === "tabla" || saved === "tarjetas") return saved;
    } catch {}
    return "tabla";
  });
  const [nuevoTipoNombre, setNuevoTipoNombre] = useState("");
  const [nuevoTipoTarget, setNuevoTipoTarget] = useState(null); // "form" | "edit" | null
  const [tarjetaModal, setTarjetaModal] = useState(null); // { entidadId, initialMode } | null

  const entidadTarjetaActiva = useMemo(() => {
    if (!tarjetaModal?.entidadId) return null;
    return (entidades || []).find((e) => e.docId === tarjetaModal.entidadId) || null;
  }, [entidades, tarjetaModal]);

  const cambiarVistaModo = (modo) => {
    setVistaModo(modo);
    try {
      localStorage.setItem("smart-finance-entidades-vista", modo);
    } catch {}
  };

  const handleTypeSelect = (value, target) => {
    if (value === NUEVO_TIPO) {
      setNuevoTipoTarget(target);
      setNuevoTipoNombre("");
      return;
    }
    if (target === "form") setForm({ ...form, type: value });
    else setEditForm({ ...editForm, type: value });
  };

  const confirmarNuevoTipo = async () => {
    const nombre = nuevoTipoNombre.trim();
    if (!nombre) return;
    const yaExiste = TYPES.some((t) => t.toLowerCase() === nombre.toLowerCase());
    if (!yaExiste) {
      await addTipoEntidad(nombre);
    }
    if (nuevoTipoTarget === "form") setForm({ ...form, type: nombre });
    else setEditForm({ ...editForm, type: nombre });
    setNuevoTipoTarget(null);
    setNuevoTipoNombre("");
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entidades;
    return entidades.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.type.toLowerCase().includes(q) ||
        (e.address || "").toLowerCase().includes(q)
    );
  }, [entidades, search]);

  const paginated = useMemo(() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [filtered, page]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const handleAdd = async () => {
    const name = form.name.trim();
    if (!name) return;
    if (!esUrlExternaValidaOpcional(form.urlPago)) {
      setFormError("Ingresa una URL de pago válida (ej. https://dgii.gov.do/marbete)");
      return;
    }
    const urlPago = normalizarUrlExterna(form.urlPago);
    setSaving(true);
    setFormError(null);
    try {
      await addEntidad({ ...form, name, urlPago });
      setForm({ name: "", type: TYPES_BASE[0], address: "", phone: "", notes: "", logoUrl: "", urlPago: "", notificarWhatsapp: true });
      setShowForm(false);
    } catch (err) {
      setFormError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (e) => {
    setEditingId(e.docId);
    setEditForm({
      name: e.name || "",
      type: e.type || TYPES[0],
      address: e.address || "",
      phone: e.phone || "",
      notes: e.notes || "",
      logoUrl: e.logoUrl || "",
      urlPago: e.urlPago || "",
      notificarWhatsapp: e.notificarWhatsapp !== false,
    });
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(null);
    setEditError(null);
  };

  const saveEdit = async () => {
    const name = editForm.name.trim();
    if (!name) {
      setEditError("El nombre no puede estar vacío");
      return;
    }
    if (!esUrlExternaValidaOpcional(editForm.urlPago)) {
      setEditError("Ingresa una URL de pago válida (ej. https://dgii.gov.do/marbete)");
      return;
    }
    const urlPago = normalizarUrlExterna(editForm.urlPago);
    setEditSaving(true);
    setEditError(null);
    try {
      await updateEntidad(editingId, { ...editForm, name, urlPago });
      cancelEdit();
    } catch (err) {
      setEditError(err.message || String(err));
    } finally {
      setEditSaving(false);
    }
  };

  const renderEditForm = () => (
    <div>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8, marginBottom: 8 }}>
        <input
          autoFocus
          value={editForm.name}
          onChange={(ev) => setEditForm({ ...editForm, name: ev.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <select
          value={editForm.type}
          onChange={(ev) => handleTypeSelect(ev.target.value, "edit")}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          {TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
          <option value={NUEVO_TIPO}>+ Agregar nuevo tipo…</option>
        </select>
      </div>

      {nuevoTipoTarget === "edit" && (
        <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
          <input
            autoFocus
            placeholder="Nombre del nuevo tipo, ej. Puesto de Bolsa"
            value={nuevoTipoNombre}
            onChange={(e) => setNuevoTipoNombre(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && confirmarNuevoTipo()}
            style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
          <button
            onClick={confirmarNuevoTipo}
            style={{ padding: "8px 14px", fontSize: 13, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer" }}
          >
            Usar
          </button>
          <button
            onClick={() => setNuevoTipoTarget(null)}
            style={{ padding: "8px 10px", fontSize: 13, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer" }}
          >
            <X size={14} />
          </button>
        </div>
      )}
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8, marginBottom: 8 }}>
        <input
          placeholder="Dirección (opcional)"
          value={editForm.address}
          onChange={(ev) => setEditForm({ ...editForm, address: ev.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <input
          placeholder="Teléfono (opcional)"
          value={editForm.phone}
          onChange={(ev) => setEditForm({ ...editForm, phone: ev.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <input
          placeholder="URL del logo (opcional, ej. https://.../logo.png)"
          value={editForm.logoUrl || ""}
          onChange={(ev) => setEditForm({ ...editForm, logoUrl: ev.target.value })}
          style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        {editForm.name.trim() && (
          <EntidadLogoBadge entidad={editForm} size={30} borderColor="var(--line)" />
        )}
      </div>
      <div style={{ position: "relative", marginBottom: 8 }}>
        <Globe size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--ink-soft)", pointerEvents: "none" }} />
        <input
          type="url"
          placeholder="Página de pago en línea (opcional, ej. https://dgii.gov.do/...)"
          value={editForm.urlPago || ""}
          onChange={(ev) => setEditForm({ ...editForm, urlPago: ev.target.value })}
          style={{ width: "100%", padding: "8px 10px 8px 30px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
      </div>
      <input
        placeholder="Notas (opcional)"
        value={editForm.notes}
        onChange={(ev) => setEditForm({ ...editForm, notes: ev.target.value })}
        style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 10 }}
      />

      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, marginBottom: 10, cursor: "pointer", color: "var(--ink)" }}>
        <input
          type="checkbox"
          checked={editForm.notificarWhatsapp}
          onChange={(ev) => setEditForm({ ...editForm, notificarWhatsapp: ev.target.checked })}
        />
        <WhatsAppIcon size={14} color="#25D366" />
        <span>Notificar pagos de préstamos vía WhatsApp</span>
      </label>
      {editForm.notificarWhatsapp && !editForm.phone && (
        <div style={{ fontSize: 11, color: "var(--amber)", marginBottom: 10, display: "flex", alignItems: "center", gap: 4 }}>
          ⚠️ Recuerda ingresar el teléfono con código de área para que WhatsApp pueda abrirse al pagar en el Checklist.
        </div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button
          onClick={saveEdit}
          disabled={editSaving}
          style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", fontSize: 13, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: editSaving ? "not-allowed" : "pointer" }}
        >
          <Check size={14} /> {editSaving ? "Guardando…" : "Guardar cambios"}
        </button>
        <button
          type="button"
          onClick={() => {
            const ent = entidades.find((x) => x.docId === editingId);
            if (ent) setTarjetaModal({ entidadId: ent.docId, initialMode: tieneTarjetaAfiliado(ent) ? "ver" : "editar" });
          }}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "7px 12px",
            fontSize: 12.5,
            fontWeight: 600,
            background: "var(--blue-bg)",
            color: "var(--blue)",
            border: "1px solid var(--line)",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          <CreditCard size={14} />
          {tieneTarjetaAfiliado(entidades.find((x) => x.docId === editingId)) ? "Ver / editar tarjeta afiliado" : "Asociar tarjeta afiliado"}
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
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 200px" }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: 11, color: "var(--ink-soft)" }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar entidad, tipo o dirección"
            style={{
              width: "100%",
              padding: "8px 10px 8px 30px",
              border: "1px solid var(--line)",
              borderRadius: 8,
              background: "var(--card)",
              fontSize: 13,
            }}
          />
        </div>
        <button
          onClick={() => setShowForm((s) => !s)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            fontSize: 13,
            fontWeight: 500,
            background: "var(--ink)",
            color: "var(--paper)",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          {showForm ? <X size={14} /> : <Plus size={14} />}
          {showForm ? "Cancelar" : "Agregar entidad"}
        </button>
        <CrudViewToggle mode={vistaModo} onChange={cambiarVistaModo} />
      </div>

      {showForm && (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
          <div
            className="despensa-formgrid"
            style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8, marginBottom: 8 }}
          >
            <input
              autoFocus
              placeholder="Nombre, ej. Banco Popular Dominicano"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <select
              value={form.type}
              onChange={(e) => handleTypeSelect(e.target.value, "form")}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              {TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
              <option value={NUEVO_TIPO}>+ Agregar nuevo tipo…</option>
            </select>
          </div>

          {nuevoTipoTarget === "form" && (
            <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
              <input
                autoFocus
                placeholder="Nombre del nuevo tipo, ej. Puesto de Bolsa"
                value={nuevoTipoNombre}
                onChange={(e) => setNuevoTipoNombre(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && confirmarNuevoTipo()}
                style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
              <button
                onClick={confirmarNuevoTipo}
                style={{ padding: "8px 14px", fontSize: 13, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer" }}
              >
                Usar
              </button>
              <button
                onClick={() => setNuevoTipoTarget(null)}
                style={{ padding: "8px 10px", fontSize: 13, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer" }}
              >
                <X size={14} />
              </button>
            </div>
          )}
          <div
            className="despensa-formgrid"
            style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8, marginBottom: 8 }}
          >
            <input
              placeholder="Dirección (opcional)"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              placeholder="Teléfono (opcional)"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <input
              placeholder="URL del logo (opcional, ej. https://.../logo.png)"
              value={form.logoUrl}
              onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            {form.name.trim() && (
              <EntidadLogoBadge entidad={form} size={30} borderColor="var(--line)" />
            )}
          </div>
          <div style={{ position: "relative", marginBottom: 8 }}>
            <Globe size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--ink-soft)", pointerEvents: "none" }} />
            <input
              type="url"
              placeholder="Página de pago en línea (opcional, ej. https://dgii.gov.do/...)"
              value={form.urlPago}
              onChange={(e) => setForm({ ...form, urlPago: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              style={{ width: "100%", padding: "8px 10px 8px 30px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
          <input
            placeholder="Notas (opcional)"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 10 }}
          />

          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, marginBottom: 10, cursor: "pointer", color: "var(--ink)" }}>
            <input
              type="checkbox"
              checked={form.notificarWhatsapp}
              onChange={(e) => setForm({ ...form, notificarWhatsapp: e.target.checked })}
            />
            <WhatsAppIcon size={14} color="#25D366" />
            <span>Notificar pagos de préstamos vía WhatsApp</span>
          </label>
          {form.notificarWhatsapp && !form.phone && (
            <div style={{ fontSize: 11, color: "var(--amber)", marginBottom: 10, display: "flex", alignItems: "center", gap: 4 }}>
              ⚠️ Recuerda ingresar el teléfono con código de área para que WhatsApp pueda abrirse al pagar en el Checklist.
            </div>
          )}

          <button
            onClick={handleAdd}
            disabled={!form.name.trim() || saving}
            style={{
              padding: "7px 16px",
              fontSize: 13,
              fontWeight: 500,
              background: form.name.trim() ? "var(--sage)" : "var(--line)",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: form.name.trim() && !saving ? "pointer" : "not-allowed",
            }}
          >
            {saving ? "Guardando…" : "Guardar entidad"}
          </button>
          {formError && (
            <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>
              No se pudo guardar: {formError}
            </div>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          {entidades.length === 0
            ? "Todavía no registraste ninguna entidad. Agrega la primera."
            : "No hay entidades que coincidan con la búsqueda."}
        </div>
      ) : !isMobile && vistaModo === "tabla" ? (
        <CrudTable
          rows={paginated}
          getRowId={(e) => e.docId}
          columns={[
            {
              key: "no",
              label: "No.",
              mono: true,
              render: (e, idx) => (
                <span style={{ color: "var(--ink-soft)", fontWeight: 600 }}>
                  {e.num != null ? `#${e.num}` : (page - 1) * PAGE_SIZE + idx + 1}
                </span>
              ),
            },
            {
              key: "name",
              label: "Entidad",
              wrap: true,
              render: (e) => {
                const safeUrl = normalizarUrlExterna(e.urlPago);
                return (
                  <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                    <EntidadLogoBadge entidad={e} size={26} borderColor="var(--line)" />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: "var(--ink)" }}>{e.name}</div>
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 11,
                            color: "var(--blue)",
                            textDecoration: "none",
                            fontWeight: 500,
                            marginTop: 1,
                          }}
                        >
                          <ExternalLink size={10} />
                          <span>{etiquetaDominioUrl(safeUrl)}</span>
                        </a>
                      )}
                      {e.notes && <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>{e.notes}</div>}
                    </div>
                  </div>
                );
              },
            },
            {
              key: "type",
              label: "Tipo",
              render: (e) => (
                <span style={{ fontSize: 12.5, fontWeight: 500, color: "var(--ink-soft)" }}>
                  {e.type || "—"}
                </span>
              ),
            },
            {
              key: "phone",
              label: "Teléfono",
              mono: true,
              render: (e) => e.phone || "—",
            },
            {
              key: "address",
              label: "Dirección",
              wrap: true,
              render: (e) => (
                <span style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>
                  {e.address || "—"}
                </span>
              ),
            },
            {
              key: "whatsapp",
              label: "WhatsApp",
              align: "center",
              render: (e) => (
                <button
                  type="button"
                  onClick={async () => {
                    const nuevoValor = !(e.notificarWhatsapp !== false);
                    await updateEntidad(e.docId, { notificarWhatsapp: nuevoValor });
                  }}
                  title={
                    e.notificarWhatsapp !== false
                      ? "WhatsApp activo: toca para pausar notificaciones de pago"
                      : "WhatsApp inactivo: toca para activar notificaciones de pago"
                  }
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "3px 8px",
                    fontSize: 11,
                    fontWeight: 600,
                    background: e.notificarWhatsapp !== false ? "rgba(37, 211, 102, 0.12)" : "var(--line-soft)",
                    color: e.notificarWhatsapp !== false ? "#10b981" : "var(--ink-soft)",
                    border: `1px solid ${e.notificarWhatsapp !== false ? "rgba(37, 211, 102, 0.3)" : "var(--line)"}`,
                    borderRadius: 6,
                    cursor: "pointer",
                  }}
                >
                  <WhatsAppIcon size={12} color={e.notificarWhatsapp !== false ? "#25D366" : "var(--ink-soft)"} />
                  <span>{e.notificarWhatsapp !== false ? "Activo" : "Pausado"}</span>
                </button>
              ),
            },
            {
              key: "tarjetaAfiliado",
              label: "Tarjeta",
              align: "center",
              render: (e) => {
                const tiene = tieneTarjetaAfiliado(e);
                return (
                  <button
                    type="button"
                    onClick={() => setTarjetaModal({ entidadId: e.docId, initialMode: tiene ? "ver" : "editar" })}
                    title={tiene ? `Mostrar tarjeta ${e.tarjetaAfiliado?.nombre || "de afiliado"}` : "Asociar tarjeta de afiliado / cliente leal"}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "3px 9px",
                      fontSize: 11,
                      fontWeight: 600,
                      background: tiene ? "var(--blue-bg)" : "var(--line-soft)",
                      color: tiene ? "var(--blue)" : "var(--ink-soft)",
                      border: `1px solid ${tiene ? "var(--blue)" : "var(--line)"}`,
                      borderRadius: 6,
                      cursor: "pointer",
                      maxWidth: 130,
                    }}
                  >
                    <CreditCard size={12} style={{ flexShrink: 0 }} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {tiene ? e.tarjetaAfiliado?.nombre || "Ver tarjeta" : "Asociar"}
                    </span>
                  </button>
                );
              },
            },
          ]}
          onEdit={(e) => startEdit(e)}
          onDelete={async (e) => {
            if (await confirm("¿Eliminar esta entidad?")) deleteEntidad(e.docId);
          }}
          isRowExpanded={(e) => editingId === e.docId}
          renderExpandedRow={() => renderEditForm()}
        />
      ) : (
        <div style={{ border: "1px solid var(--line)", borderRadius: 10, overflow: "hidden", background: "var(--card)", minHeight: PAGE_SIZE * 53 }}>
          {paginated.map((e, i) => (
            <div
              key={e.docId}
              data-record-id={e.docId}
              className="despensa-row"
              style={{
                padding: "10px 12px",
                borderTop: i === 0 ? "none" : "1px solid var(--line-soft)",
              }}
            >
              {editingId === e.docId ? (
                renderEditForm()
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    className="despensa-mono"
                    style={{ fontSize: 11, color: "var(--ink-soft)", width: 28, flexShrink: 0 }}
                  >
                    #{e.num}
                  </span>
                  <EntidadLogoBadge entidad={e} size={28} borderColor="var(--line)" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 14, fontWeight: 500 }}>{e.name}</span>
                      {e.notificarWhatsapp !== false && e.phone && (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            padding: "2px 7px",
                            borderRadius: 10,
                            background: "rgba(37, 211, 102, 0.14)",
                            color: "#10b981",
                            border: "1px solid rgba(37, 211, 102, 0.35)",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                          title={`Notificaciones vía WhatsApp activadas para ${e.phone}`}
                        >
                          <WhatsAppIcon size={11} color="#10b981" /> WhatsApp activo
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                      <span>{e.type}</span>
                      {e.address && (
                        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                          <MapPin size={11} /> {e.address}
                        </span>
                      )}
                      {e.phone && (
                        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                          <Phone size={11} /> {e.phone}
                        </span>
                      )}
                      {(() => {
                        const safeUrl = normalizarUrlExterna(e.urlPago);
                        if (!safeUrl) return null;
                        return (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              padding: "2px 8px",
                              fontSize: 11,
                              fontWeight: 600,
                              background: "var(--blue-bg)",
                              color: "var(--blue)",
                              border: "1px solid var(--line)",
                              borderRadius: 6,
                              textDecoration: "none",
                            }}
                          >
                            <ExternalLink size={11} />
                            <span>{etiquetaDominioUrl(safeUrl)}</span>
                          </a>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={async () => {
                          const nuevoValor = !(e.notificarWhatsapp !== false);
                          await updateEntidad(e.docId, { notificarWhatsapp: nuevoValor });
                        }}
                        title={
                          e.notificarWhatsapp !== false
                            ? "WhatsApp activo: toca para pausar notificaciones de pago"
                            : "WhatsApp inactivo: toca para activar notificaciones de pago"
                        }
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          padding: "2px 8px",
                          fontSize: 11,
                          fontWeight: 600,
                          background: e.notificarWhatsapp !== false ? "rgba(37, 211, 102, 0.12)" : "var(--line-soft)",
                          color: e.notificarWhatsapp !== false ? "#10b981" : "var(--ink-soft)",
                          border: `1px solid ${e.notificarWhatsapp !== false ? "rgba(37, 211, 102, 0.3)" : "var(--line)"}`,
                          borderRadius: 6,
                          cursor: "pointer",
                        }}
                      >
                        <WhatsAppIcon size={12} color={e.notificarWhatsapp !== false ? "#25D366" : "var(--ink-soft)"} />
                        <span>{e.notificarWhatsapp !== false ? "WS Activado" : "WS Desactivado"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setTarjetaModal({
                            entidadId: e.docId,
                            initialMode: tieneTarjetaAfiliado(e) ? "ver" : "editar",
                          })
                        }
                        title={
                          tieneTarjetaAfiliado(e)
                            ? `Mostrar tarjeta ${e.tarjetaAfiliado?.nombre || "de afiliado"}`
                            : "Asociar tarjeta de afiliado / cliente leal"
                        }
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          padding: "2px 8px",
                          fontSize: 11,
                          fontWeight: 600,
                          background: tieneTarjetaAfiliado(e) ? "var(--blue-bg)" : "var(--line-soft)",
                          color: tieneTarjetaAfiliado(e) ? "var(--blue)" : "var(--ink-soft)",
                          border: `1px solid ${tieneTarjetaAfiliado(e) ? "var(--blue)" : "var(--line)"}`,
                          borderRadius: 6,
                          cursor: "pointer",
                        }}
                      >
                        <CreditCard size={12} />
                        <span>
                          {tieneTarjetaAfiliado(e)
                            ? e.tarjetaAfiliado?.nombre || "Tarjeta afiliado"
                            : "Asociar tarjeta"}
                        </span>
                      </button>
                    </div>
                  </div>
                  <button
                    onClick={() => startEdit(e)}
                    title="Editar entidad"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: 30,
                      height: 30,
                      background: "transparent",
                      color: "var(--ink-soft)",
                      border: "none",
                      borderRadius: 7,
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    onClick={async () => {
                      if (await confirm("¿Eliminar esta entidad?")) deleteEntidad(e.docId);
                    }}
                    title="Eliminar entidad"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: 30,
                      height: 30,
                      background: "transparent",
                      color: "var(--stamp)",
                      border: "none",
                      borderRadius: 7,
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Pagination page={page} totalItems={filtered.length} pageSize={PAGE_SIZE} onPageChange={setPage} />

      {entidadTarjetaActiva && (
        <TarjetaAfiliadoModal
          entidad={entidadTarjetaActiva}
          initialMode={tarjetaModal?.initialMode || "ver"}
          onClose={() => setTarjetaModal(null)}
        />
      )}
    </div>
  );
}
