import React, { useMemo, useState } from "react";
import {
  Plus,
  Trash2,
  X,
  Pencil,
  Check,
  Car,
  Home,
  Laptop,
  Package2,
  Wrench,
  Calendar,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Box,
  Tag,
  CarFront,
  ClipboardCheck,
  FileText,
  Contact,
  AlertTriangle,
  Clock,
  ExternalLink,
} from "lucide-react";
import {
  addActivo,
  deleteActivo,
  updateActivoEstado,
  updateActivo,
  addMantenimiento,
  deleteMantenimiento,
  addSeguro,
  updateSeguro,
  addRenovacion,
  updateRenovacion,
} from "../lib/db";
import { confirm } from "../lib/confirm";
import Vehiculo3DViewer from "./Vehiculo3DViewer.jsx";

const TIPOS = ["Vehículo", "Propiedad", "Electrodoméstico", "Equipo electrónico", "Otro"];
const ESTADOS = ["Activo", "Vendido", "Dado de baja"];
const TIPOS_MANTENIMIENTO = ["Cambio de aceite", "Frenos", "Llantas/Neumáticos", "Revisión general", "Reparación", "Otro"];

const TIPO_ICONS = {
  Vehículo: Car,
  Propiedad: Home,
  Electrodoméstico: Laptop,
  "Equipo electrónico": Laptop,
  Otro: Package2,
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

function diasHasta(fecha) {
  if (!fecha) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const target = new Date(fecha + "T00:00:00");
  return Math.round((target - hoy) / 86400000);
}

// Barra de vigencia de un seguro: 100% justo cuando empieza la póliza, baja
// linealmente hasta 0% en la fecha de vencimiento. El color cambia según
// cuánto quede: verde con tranquilidad, ámbar cerca del vencimiento, rojo
// si ya venció.
function SeguroVigenciaBar({ seguro }) {
  if (!seguro?.fechaVencimiento) return null;

  const inicio = seguro.fechaInicio ? new Date(seguro.fechaInicio + "T00:00:00") : null;
  const fin = new Date(seguro.fechaVencimiento + "T00:00:00");
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  const diasRestantes = diasHasta(seguro.fechaVencimiento);
  let pct;
  if (!inicio || inicio >= fin) {
    // Sin fecha de inicio válida: solo se sabe cuánto falta, no el total
    // de la vigencia — se muestra 100% si falta más de un año, escalando
    // desde ahí hasta 0%.
    pct = Math.max(0, Math.min(100, (diasRestantes / 365) * 100));
  } else {
    const totalDias = (fin - inicio) / 86400000;
    const transcurridos = (hoy - inicio) / 86400000;
    pct = Math.max(0, Math.min(100, 100 - (transcurridos / totalDias) * 100));
  }

  const color = diasRestantes < 0 ? "var(--stamp)" : diasRestantes <= 30 ? "#d9a441" : "var(--sage)";
  const etiqueta =
    diasRestantes < 0
      ? `Vencido hace ${Math.abs(diasRestantes)}d`
      : diasRestantes === 0
      ? "Vence hoy"
      : `${diasRestantes}d de cobertura restante`;

  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <span style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 4 }}>
          <ShieldCheck size={11} /> {seguro.entidadName || seguro.tipo || "Seguro"}
        </span>
        <span className="despensa-mono" style={{ fontSize: 10.5, fontWeight: 600, color }}>
          {etiqueta}
        </span>
      </div>
      <div style={{ width: "100%", height: 5, borderRadius: 4, background: "var(--line-soft)", overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 4, transition: "width 0.3s ease" }} />
      </div>
    </div>
  );
}

const emptyForm = () => ({
  nombre: "",
  tipo: TIPOS[0],
  marca: "",
  modelo: "",
  anio: "",
  identificador: "",
  fechaCompra: "",
  valorCompra: "",
  proximoMantenimiento: "",
  estado: "Activo",
  notas: "",
});

function toEditForm(a) {
  return {
    nombre: a.nombre || "",
    tipo: a.tipo || TIPOS[0],
    marca: a.marca || "",
    modelo: a.modelo || "",
    anio: a.anio != null ? String(a.anio) : "",
    identificador: a.identificador || "",
    fechaCompra: a.fechaCompra || "",
    valorCompra: a.valorCompra != null ? String(a.valorCompra) : "",
    proximoMantenimiento: a.proximoMantenimiento || "",
    estado: a.estado || "Activo",
    notas: a.notas || "",
  };
}

const emptyMantForm = () => ({
  fecha: todayStr(),
  tipo: TIPOS_MANTENIMIENTO[0],
  costo: "",
  kilometraje: "",
  notas: "",
});

export default function Activos({ activos, mantenimientos, seguros = [], renovaciones = [], onNavigate }) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [expandidoId, setExpandidoId] = useState(null);
  const [vehiculo3DOpenId, setVehiculo3DOpenId] = useState(undefined);
  const [mantForm, setMantForm] = useState(emptyMantForm);
  const [mantSaving, setMantSaving] = useState(false);
  const [mantError, setMantError] = useState(null);

  const esActivoVehiculo = (a) =>
    a?.tipo === "Vehículo" || /\b(cr-?v|honda|veh[ií]culo|carro|auto|suv)\b/i.test(a?.nombre || "");

  const vehiculosCount = useMemo(
    () => (activos || []).filter((a) => esActivoVehiculo(a)).length,
    [activos]
  );

  const primerVehiculo = useMemo(
    () => (activos || []).find((a) => esActivoVehiculo(a)) || null,
    [activos]
  );
  const activo3DActualId = vehiculo3DOpenId === undefined ? primerVehiculo?.id || null : vehiculo3DOpenId;

  const mantenimientosPorActivo = useMemo(() => {
    const map = {};
    for (const m of mantenimientos) {
      if (!m.activoId) continue;
      if (!map[m.activoId]) map[m.activoId] = [];
      map[m.activoId].push(m);
    }
    return map;
  }, [mantenimientos]);

  // Para cada activo, el seguro vigente más relevante (el que vence más
  // adelante, si tiene varios registrados) — para mostrar su vigencia con
  // una barra de progreso decreciente.
  const seguroPorActivo = useMemo(() => {
    const map = {};
    for (const s of seguros || []) {
      if (!s.activoId || !s.fechaVencimiento) continue;
      const actual = map[s.activoId];
      if (!actual || s.fechaVencimiento > actual.fechaVencimiento) map[s.activoId] = s;
    }
    return map;
  }, [seguros]);

  const abrirFormularioCRV = () => {
    setForm({
      ...emptyForm(),
      nombre: "Honda CR-V 2014 Blanca",
      tipo: "Vehículo",
      marca: "Honda",
      modelo: "CR-V",
      anio: "2014",
    });
    setShowForm(true);
  };

  const startEdit = (a) => {
    setEditingId(a.id);
    setEditForm(toEditForm(a));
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
      setFormError("Ingresa un nombre, ej. Honda CR-V 2014");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await addActivo({
        nombre,
        tipo: form.tipo,
        marca: form.marca.trim(),
        modelo: form.modelo.trim(),
        anio: parseInt(form.anio, 10) || null,
        identificador: form.identificador.trim(),
        fechaCompra: form.fechaCompra || null,
        valorCompra: parseFloat(form.valorCompra) || null,
        proximoMantenimiento: form.proximoMantenimiento || null,
        estado: form.estado,
        notas: form.notas.trim(),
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
    const nombre = editForm.nombre.trim();
    if (!nombre) {
      setEditError("Ingresa un nombre para el activo");
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      await updateActivo(editingId, {
        nombre,
        tipo: editForm.tipo,
        marca: editForm.marca.trim(),
        modelo: editForm.modelo.trim(),
        anio: parseInt(editForm.anio, 10) || null,
        identificador: editForm.identificador.trim(),
        fechaCompra: editForm.fechaCompra || null,
        valorCompra: parseFloat(editForm.valorCompra) || null,
        proximoMantenimiento: editForm.proximoMantenimiento || null,
        estado: editForm.estado,
        notas: editForm.notas.trim(),
      });
      cancelEdit();
    } catch (err) {
      setEditError(err.message || String(err));
    } finally {
      setEditSaving(false);
    }
  };

  const abrirMantenimiento = (activoId) => {
    setExpandidoId(expandidoId === activoId ? null : activoId);
    setMantForm(emptyMantForm());
    setMantError(null);
  };

  const guardarMantenimiento = async (activo) => {
    setMantSaving(true);
    setMantError(null);
    try {
      await addMantenimiento({
        activoId: activo.id,
        activoNombre: activo.nombre,
        fecha: mantForm.fecha,
        tipo: mantForm.tipo,
        costo: parseFloat(mantForm.costo) || null,
        kilometraje: parseInt(mantForm.kilometraje, 10) || null,
        notas: mantForm.notas.trim(),
      });
      setMantForm(emptyMantForm());
    } catch (err) {
      setMantError(err.message || String(err));
    } finally {
      setMantSaving(false);
    }
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", marginBottom: 12 }}>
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
          {showForm ? "Cancelar" : "Agregar activo"}
        </button>
      </div>

      {showForm && (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8, marginBottom: 8 }}>
            <input
              autoFocus
              placeholder="Nombre, ej. Honda CR-V 2014"
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <select
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              {TIPOS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
            <input
              placeholder="Marca (opcional)"
              value={form.marca}
              onChange={(e) => setForm({ ...form, marca: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              placeholder="Modelo (opcional)"
              value={form.modelo}
              onChange={(e) => setForm({ ...form, modelo: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              className="despensa-mono"
              type="number"
              placeholder="Año"
              value={form.anio}
              onChange={(e) => setForm({ ...form, anio: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <input
              placeholder="Placa / No. de serie (opcional)"
              value={form.identificador}
              onChange={(e) => setForm({ ...form, identificador: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              placeholder="Valor de compra (opcional)"
              value={form.valorCompra}
              onChange={(e) => setForm({ ...form, valorCompra: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
            <input
              type="date"
              value={form.fechaCompra}
              onChange={(e) => setForm({ ...form, fechaCompra: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              title="Fecha de compra"
            />
            <input
              type="date"
              value={form.proximoMantenimiento}
              onChange={(e) => setForm({ ...form, proximoMantenimiento: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              title="Próximo mantenimiento"
            />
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

          <input
            placeholder="Notas (opcional)"
            value={form.notas}
            onChange={(e) => setForm({ ...form, notas: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 10 }}
          />

          <button
            onClick={handleAdd}
            disabled={saving}
            style={{ padding: "7px 16px", fontSize: 13, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: saving ? "not-allowed" : "pointer" }}
          >
            {saving ? "Guardando…" : "Guardar activo"}
          </button>
          {formError && <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>{formError}</div>}
        </div>
      )}

      {!primerVehiculo && (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 12, padding: 14, marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--sage-bg)", color: "var(--sage)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Car size={16} />
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>Honda CR-V 2014 Blanca</div>
                <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>Modelo 3D interactivo del vehículo</div>
              </div>
            </div>
            <button
              type="button"
              onClick={abrirFormularioCRV}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 12px", fontSize: 12, fontWeight: 600, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer" }}
            >
              <Plus size={13} /> Registrar en Activos
            </button>
          </div>
          <EtiquetasDocumentosVehiculo
            activo={null}
            nombreVehiculo="Honda CR-V 2014 Blanca"
            seguros={seguros}
            renovaciones={renovaciones}
            vehiculosCount={vehiculosCount}
            onNavigate={onNavigate}
            onRequireRegistroVehiculo={abrirFormularioCRV}
          />
          <Vehiculo3DViewer
            nombre="Honda CR-V 2014"
            placa="CR-V 2014"
            subtitulo="White Diamond Pearl · 4ta Generación"
          />
        </div>
      )}

      {activos.length === 0 ? (
        <div style={{ textAlign: "center", padding: "1.25rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          Todavía no registraste ningún activo. Agrega tu vehículo, propiedad, o cualquier pertenencia que
          quieras llevar seguimiento de mantenimiento.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {activos.map((a) => {
            const Icon = TIPO_ICONS[a.tipo] || Package2;
            const isEditing = editingId === a.id;
            const historial = mantenimientosPorActivo[a.id] || [];
            const seguroActivo = seguroPorActivo[a.id];
            const totalMantenimiento = historial.reduce((s, m) => s + (Number(m.costo) || 0), 0);
            const diasProximo = diasHasta(a.proximoMantenimiento);
            const expandido = expandidoId === a.id;

            if (isEditing) {
              return (
                <div key={a.id} style={{ background: "var(--card)", border: "1px solid var(--stamp)", borderRadius: 10, padding: 14 }}>
                  <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8, marginBottom: 8 }}>
                    <input
                      value={editForm.nombre}
                      onChange={(e) => setEditForm({ ...editForm, nombre: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                    />
                    <select
                      value={editForm.tipo}
                      onChange={(e) => setEditForm({ ...editForm, tipo: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                    >
                      {TIPOS.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
                    <input
                      placeholder="Marca"
                      value={editForm.marca}
                      onChange={(e) => setEditForm({ ...editForm, marca: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                    />
                    <input
                      placeholder="Modelo"
                      value={editForm.modelo}
                      onChange={(e) => setEditForm({ ...editForm, modelo: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                    />
                    <input
                      className="despensa-mono"
                      type="number"
                      placeholder="Año"
                      value={editForm.anio}
                      onChange={(e) => setEditForm({ ...editForm, anio: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                    />
                  </div>
                  <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                    <input
                      placeholder="Placa / No. de serie"
                      value={editForm.identificador}
                      onChange={(e) => setEditForm({ ...editForm, identificador: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                    />
                    <input
                      className="despensa-mono"
                      type="number"
                      step="0.01"
                      placeholder="Valor de compra"
                      value={editForm.valorCompra}
                      onChange={(e) => setEditForm({ ...editForm, valorCompra: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                    />
                  </div>
                  <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
                    <input
                      type="date"
                      value={editForm.fechaCompra}
                      onChange={(e) => setEditForm({ ...editForm, fechaCompra: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                      title="Fecha de compra"
                    />
                    <input
                      type="date"
                      value={editForm.proximoMantenimiento}
                      onChange={(e) => setEditForm({ ...editForm, proximoMantenimiento: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                      title="Próximo mantenimiento"
                    />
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
                  <input
                    placeholder="Notas (opcional)"
                    value={editForm.notas}
                    onChange={(e) => setEditForm({ ...editForm, notas: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 10 }}
                  />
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
            }

            return (
              <div key={a.id} data-record-id={a.id} style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0 }}>
                    <div style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--sage-bg)", color: "var(--sage)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <Icon size={15} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 14, fontWeight: 500 }}>{a.nombre}</span>
                        <EstadoBadge estado={a.estado} onChange={(estado) => updateActivoEstado(a.id, estado)} />
                        {diasProximo != null && a.estado === "Activo" && (
                          <span
                            className="despensa-mono"
                            style={{
                              fontSize: 9.5,
                              fontWeight: 600,
                              padding: "1px 7px",
                              borderRadius: 12,
                              background: diasProximo <= 7 ? "var(--stamp-bg)" : "var(--line-soft)",
                              color: diasProximo <= 7 ? "var(--stamp)" : "var(--ink-soft)",
                            }}
                          >
                            {diasProximo < 0 ? "Mantenimiento vencido" : diasProximo === 0 ? "Mantenimiento hoy" : `Mantenimiento en ${diasProximo}d`}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 3 }}>
                        {a.tipo}
                        {a.marca && <> · {a.marca}</>}
                        {a.modelo && <> {a.modelo}</>}
                        {a.anio && <> · {a.anio}</>}
                        {a.identificador && <> · {a.identificador}</>}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 2, flexShrink: 0 }}>
                    <button
                      onClick={() => startEdit(a)}
                      title="Editar"
                      style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", color: "var(--ink-soft)", border: "none", borderRadius: 6, cursor: "pointer" }}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={async () => {
                        if (await confirm("¿Eliminar este activo? Se perderá su información y su historial de mantenimiento seguirá guardado por separado.")) deleteActivo(a.id);
                      }}
                      title="Eliminar"
                      style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", color: "var(--stamp)", border: "none", borderRadius: 6, cursor: "pointer" }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(100px, 1fr))", gap: 10, marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
                  <Field label="Valor de compra" value={a.valorCompra != null ? formatMoney(a.valorCompra) : "—"} />
                  <Field label="Fecha de compra" value={a.fechaCompra ? formatDateDisplay(a.fechaCompra) : "—"} />
                  <Field label="Próx. mantenimiento" value={a.proximoMantenimiento ? formatDateDisplay(a.proximoMantenimiento) : "—"} />
                  <Field label="Gastado en mantenimiento" value={<span style={{ color: totalMantenimiento > 0 ? "var(--stamp)" : "var(--ink)" }}>{formatMoney(totalMantenimiento)}</span>} />
                </div>

                {seguroActivo && <SeguroVigenciaBar seguro={seguroActivo} />}

                {esActivoVehiculo(a) && (
                  <EtiquetasDocumentosVehiculo
                    activo={a}
                    nombreVehiculo={a.nombre}
                    seguros={seguros}
                    renovaciones={renovaciones}
                    vehiculosCount={vehiculosCount}
                    onNavigate={onNavigate}
                  />
                )}

                {a.notas && <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 8 }}>{a.notas}</div>}

                <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 10, flexWrap: "wrap" }}>
                  <button
                    onClick={() => abrirMantenimiento(a.id)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 12,
                      color: "var(--sage)",
                      background: "transparent",
                      border: "none",
                      cursor: "pointer",
                      padding: 0,
                    }}
                  >
                    <Wrench size={12} />
                    Mantenimiento ({historial.length})
                    {expandido ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>
                  {esActivoVehiculo(a) && (
                    <button
                      type="button"
                      onClick={() => setVehiculo3DOpenId(activo3DActualId === a.id ? null : a.id)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        fontSize: 12,
                        fontWeight: 500,
                        color: activo3DActualId === a.id ? "var(--ink)" : "var(--sage)",
                        background: "var(--paper)",
                        border: "1px solid var(--line)",
                        borderRadius: 7,
                        cursor: "pointer",
                        padding: "4px 9px",
                      }}
                    >
                      <Box size={12} />
                      {activo3DActualId === a.id ? "Ocultar modelo 3D" : "Ver modelo 3D"}
                    </button>
                  )}
                </div>

                {esActivoVehiculo(a) && activo3DActualId === a.id && (
                  <Vehiculo3DViewer
                    nombre={a.nombre || "Honda CR-V 2014"}
                    placa={a.identificador || "CR-V 2014"}
                    subtitulo={[a.marca || "Honda", a.modelo || "CR-V", a.anio || "2014", "Blanco Perla"].filter(Boolean).join(" · ")}
                  />
                )}

                {expandido && (
                  <div style={{ marginTop: 12, borderTop: "1px solid var(--line-soft)", paddingTop: 12 }}>
                    <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1.3fr", gap: 6, marginBottom: 6 }}>
                      <input
                        type="date"
                        value={mantForm.fecha}
                        onChange={(e) => setMantForm({ ...mantForm, fecha: e.target.value })}
                        style={{ padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5 }}
                      />
                      <select
                        value={mantForm.tipo}
                        onChange={(e) => setMantForm({ ...mantForm, tipo: e.target.value })}
                        style={{ padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5, background: "var(--card)" }}
                      >
                        {TIPOS_MANTENIMIENTO.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                    <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 6 }}>
                      <input
                        className="despensa-mono"
                        type="number"
                        step="0.01"
                        placeholder="Costo (opcional)"
                        value={mantForm.costo}
                        onChange={(e) => setMantForm({ ...mantForm, costo: e.target.value })}
                        style={{ padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5 }}
                      />
                      <input
                        className="despensa-mono"
                        type="number"
                        placeholder="Kilometraje (opcional)"
                        value={mantForm.kilometraje}
                        onChange={(e) => setMantForm({ ...mantForm, kilometraje: e.target.value })}
                        style={{ padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5 }}
                      />
                    </div>
                    <input
                      placeholder="Notas (opcional)"
                      value={mantForm.notas}
                      onChange={(e) => setMantForm({ ...mantForm, notas: e.target.value })}
                      style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5, marginBottom: 8 }}
                    />
                    <button
                      onClick={() => guardarMantenimiento(a)}
                      disabled={mantSaving}
                      style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 12px", fontSize: 12, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 7, cursor: mantSaving ? "not-allowed" : "pointer", marginBottom: 10 }}
                    >
                      <Plus size={12} /> {mantSaving ? "Guardando…" : "Registrar mantenimiento"}
                    </button>
                    {mantError && <div style={{ fontSize: 11.5, color: "var(--stamp)", marginBottom: 8 }}>{mantError}</div>}

                    {historial.length === 0 ? (
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>Sin registros de mantenimiento todavía.</div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {historial.map((m) => (
                          <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--paper)", borderRadius: 7, padding: "6px 9px" }}>
                            <Calendar size={11} style={{ color: "var(--ink-soft)", flexShrink: 0 }} />
                            <span style={{ fontSize: 11.5, color: "var(--ink-soft)", flexShrink: 0 }}>{formatDateDisplay(m.fecha)}</span>
                            <span style={{ fontSize: 12, fontWeight: 500, flex: 1, minWidth: 0 }}>{m.tipo}</span>
                            {m.kilometraje != null && (
                              <span className="despensa-mono" style={{ fontSize: 10.5, color: "var(--ink-soft)", flexShrink: 0 }}>{m.kilometraje} km</span>
                            )}
                            {m.costo != null && (
                              <span className="despensa-mono" style={{ fontSize: 12, fontWeight: 600, color: "var(--stamp)", flexShrink: 0 }}>{formatMoney(m.costo)}</span>
                            )}
                            <button
                              onClick={async () => {
                                if (await confirm("¿Eliminar este registro de mantenimiento?")) deleteMantenimiento(m.id);
                              }}
                              style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 20, height: 20, background: "transparent", color: "var(--ink-soft)", border: "none", cursor: "pointer", flexShrink: 0 }}
                            >
                              <X size={11} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Field({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: 10, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>{label}</div>
      <div className="despensa-mono" style={{ fontSize: 12.5, marginTop: 2 }}>{value}</div>
    </div>
  );
}

function EstadoBadge({ estado, onChange }) {
  const colors = {
    Activo: { bg: "var(--sage-bg)", color: "var(--sage)" },
    Vendido: { bg: "var(--line-soft)", color: "var(--ink-soft)" },
    "Dado de baja": { bg: "var(--stamp-bg)", color: "var(--stamp)" },
  };
  const c = colors[estado] || colors.Activo;
  return (
    <select
      value={estado}
      onChange={(e) => onChange(e.target.value)}
      style={{ fontSize: 10.5, fontWeight: 500, padding: "2px 6px", borderRadius: 20, border: "none", background: c.bg, color: c.color, cursor: "pointer" }}
    >
      {ESTADOS.map((e) => (
        <option key={e} value={e}>{e}</option>
      ))}
    </select>
  );
}

const SUGERENCIAS_DOCUMENTOS_VEHICULO = [
  "Extintor y triángulo",
  "Botiquín de emergencia",
  "Paso Rápido / Peaje",
  "Certificado de no multa",
  "Permiso de tintado",
  "Gato y llave de cruz",
];

function elegirMejorRegistro(items) {
  if (!items || items.length === 0) return null;
  return [...items].sort((a, b) => {
    const aActivo = a.estado === "Activo" ? 1 : 0;
    const bActivo = b.estado === "Activo" ? 1 : 0;
    if (aActivo !== bActivo) return bActivo - aActivo;
    return (b.fechaVencimiento || "").localeCompare(a.fechaVencimiento || "");
  })[0];
}

function evaluarEstadoEtiqueta({ registrado, estado, fechaVencimiento, numeroReferencia, diasAviso }) {
  if (!registrado) {
    return { tone: "empty", statusText: "Sin registrar", alDia: false };
  }
  const estadoNorm = estado || "Al día";
  if (estadoNorm === "Cancelado") {
    return { tone: "muted", statusText: "Cancelado", alDia: false };
  }
  if (estadoNorm === "Vencido") {
    return { tone: "danger", statusText: "Vencido", alDia: false };
  }
  if (estadoNorm === "Pendiente" || estadoNorm === "Por renovar") {
    return { tone: "warn", statusText: estadoNorm, alDia: false };
  }
  const dias = diasHasta(fechaVencimiento);
  const aviso = Number.isFinite(Number(diasAviso)) ? Number(diasAviso) : 30;
  if (dias != null) {
    if (dias < 0) {
      return { tone: "danger", statusText: `Vencido hace ${Math.abs(dias)}d`, alDia: false };
    }
    if (dias === 0) {
      return { tone: "warn", statusText: "Vence hoy", alDia: true };
    }
    if (dias <= aviso) {
      return { tone: "warn", statusText: `Vence en ${dias}d`, alDia: true };
    }
    return { tone: "ok", statusText: `Al día · ${formatDateDisplay(fechaVencimiento)}`, alDia: true };
  }
  if (numeroReferencia) {
    return { tone: "ok", statusText: `Al día · ${numeroReferencia}`, alDia: true };
  }
  return { tone: "ok", statusText: "Al día", alDia: true };
}

function EtiquetasDocumentosVehiculo({
  activo,
  nombreVehiculo,
  seguros = [],
  renovaciones = [],
  vehiculosCount = 0,
  onNavigate,
  onRequireRegistroVehiculo,
}) {
  const [selectedKey, setSelectedKey] = useState(null);
  const [editor, setEditor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const etiquetas = useMemo(() => {
    const activoId = activo?.id || null;
    const permitirFallbackUnico = vehiculosCount <= 1;

    // 1. Póliza de seguro del vehículo
    const segurosAsociados = (seguros || []).filter((s) =>
      activoId ? s.activoId === activoId : s.tipo === "Vehículo"
    );
    const segurosFinales =
      segurosAsociados.length > 0
        ? segurosAsociados
        : permitirFallbackUnico
        ? (seguros || []).filter((s) => s.tipo === "Vehículo" && !s.activoId)
        : [];
    const poliza = elegirMejorRegistro(segurosFinales);

    // 2. Renovaciones asociadas al vehículo (Marbete, Inspección técnica, Licencia, etc.)
    const matchVehiculoRenovacion = (r, tipo) => {
      if (r.tipo !== tipo) return false;
      if (activoId && r.activoId === activoId) return true;
      if (tipo === "Licencia de conducir" && !r.activoId) return true;
      if (permitirFallbackUnico && !r.activoId) return true;
      return false;
    };

    const marbete = elegirMejorRegistro((renovaciones || []).filter((r) => matchVehiculoRenovacion(r, "Marbete")));
    const inspeccion = elegirMejorRegistro(
      (renovaciones || []).filter((r) => matchVehiculoRenovacion(r, "Inspección técnica"))
    );
    const licenciaRenov = elegirMejorRegistro(
      (renovaciones || []).filter((r) => matchVehiculoRenovacion(r, "Licencia de conducir"))
    );

    const docsPersonalizados = Array.isArray(activo?.documentosVehiculo) ? activo.documentosVehiculo : [];
    const matriculaDoc = docsPersonalizados.find((d) => d.id === "matricula" || d.tipo === "Matrícula") || null;
    const licenciaDoc = docsPersonalizados.find((d) => d.id === "licencia" || d.tipo === "Licencia de conducir") || null;

    const list = [
      {
        key: "poliza",
        kind: "seguro",
        nombre: "Póliza de seguro",
        Icon: ShieldCheck,
        record: poliza,
        registrado: Boolean(poliza),
        estado: poliza?.estado || "Activo",
        numeroReferencia: poliza?.numeroPoliza || "",
        entidad: poliza?.entidadName || "",
        fechaInicio: poliza?.fechaInicio || todayStr(),
        fechaVencimiento: poliza?.fechaVencimiento || "",
        notas: poliza?.notas || "",
        diasAviso: poliza?.diasAviso ?? 30,
        fuenteLabel: "Seguros",
        navTab: "seguros",
      },
      {
        key: "marbete",
        kind: "renovacion",
        tipoRenovacion: "Marbete",
        nombre: "Marbete",
        Icon: CarFront,
        record: marbete,
        registrado: Boolean(marbete),
        estado: marbete?.estado || "Activo",
        numeroReferencia: marbete?.numeroReferencia || "",
        entidad: marbete?.entidadName || "",
        fechaInicio: marbete?.fechaInicio || todayStr(),
        fechaVencimiento: marbete?.fechaVencimiento || "",
        notas: marbete?.notas || "",
        diasAviso: marbete?.diasAviso ?? 30,
        fuenteLabel: "Renovaciones",
        navTab: "renovaciones",
      },
      {
        key: "inspeccion",
        kind: "renovacion",
        tipoRenovacion: "Inspección técnica",
        nombre: "Inspección técnica",
        Icon: ClipboardCheck,
        record: inspeccion,
        registrado: Boolean(inspeccion),
        estado: inspeccion?.estado || "Activo",
        numeroReferencia: inspeccion?.numeroReferencia || "",
        entidad: inspeccion?.entidadName || "",
        fechaInicio: inspeccion?.fechaInicio || todayStr(),
        fechaVencimiento: inspeccion?.fechaVencimiento || "",
        notas: inspeccion?.notas || "",
        diasAviso: inspeccion?.diasAviso ?? 30,
        fuenteLabel: "Renovaciones",
        navTab: "renovaciones",
      },
      {
        key: "matricula",
        kind: "customDoc",
        docId: matriculaDoc?.id || "matricula",
        tipoDoc: "Matrícula",
        nombre: matriculaDoc?.nombre || "Matrícula",
        Icon: FileText,
        record: matriculaDoc,
        registrado: Boolean(matriculaDoc),
        estado: matriculaDoc?.estado || "Al día",
        numeroReferencia: matriculaDoc?.numeroReferencia || "",
        entidad: matriculaDoc?.entidad || "",
        fechaVencimiento: matriculaDoc?.fechaVencimiento || "",
        notas: matriculaDoc?.notas || "",
        diasAviso: 30,
        fuenteLabel: "Documento del vehículo",
      },
      licenciaRenov
        ? {
            key: "licencia",
            kind: "renovacion",
            tipoRenovacion: "Licencia de conducir",
            nombre: "Licencia de conducir",
            Icon: Contact,
            record: licenciaRenov,
            registrado: true,
            estado: licenciaRenov.estado || "Activo",
            numeroReferencia: licenciaRenov.numeroReferencia || "",
            entidad: licenciaRenov.entidadName || "",
            fechaInicio: licenciaRenov.fechaInicio || todayStr(),
            fechaVencimiento: licenciaRenov.fechaVencimiento || "",
            notas: licenciaRenov.notas || "",
            diasAviso: licenciaRenov.diasAviso ?? 30,
            fuenteLabel: "Renovaciones",
            navTab: "renovaciones",
          }
        : {
            key: "licencia",
            kind: "customDoc",
            docId: licenciaDoc?.id || "licencia",
            tipoDoc: "Licencia de conducir",
            nombre: licenciaDoc?.nombre || "Licencia de conducir",
            Icon: Contact,
            record: licenciaDoc,
            registrado: Boolean(licenciaDoc),
            estado: licenciaDoc?.estado || "Al día",
            numeroReferencia: licenciaDoc?.numeroReferencia || "",
            entidad: licenciaDoc?.entidad || "",
            fechaVencimiento: licenciaDoc?.fechaVencimiento || "",
            notas: licenciaDoc?.notas || "",
            diasAviso: 30,
            fuenteLabel: "Documento del vehículo",
            navTab: "renovaciones",
          },
    ];

    // Otras renovaciones ligadas explícitamente a este vehículo
    if (activoId) {
      for (const r of renovaciones || []) {
        if (
          r.activoId === activoId &&
          r.tipo !== "Marbete" &&
          r.tipo !== "Inspección técnica" &&
          r.tipo !== "Licencia de conducir"
        ) {
          list.push({
            key: `ren-${r.id}`,
            kind: "renovacion",
            tipoRenovacion: r.tipo || "Otro",
            nombre: r.nombre || r.tipo || "Trámite",
            Icon: FileText,
            record: r,
            registrado: true,
            estado: r.estado || "Activo",
            numeroReferencia: r.numeroReferencia || "",
            entidad: r.entidadName || "",
            fechaInicio: r.fechaInicio || todayStr(),
            fechaVencimiento: r.fechaVencimiento || "",
            notas: r.notas || "",
            diasAviso: r.diasAviso ?? 30,
            fuenteLabel: "Renovaciones",
            navTab: "renovaciones",
          });
        }
      }
    }

    // Documentos y requisitos adicionales guardados en el activo
    for (const d of docsPersonalizados) {
      if (d.id === "matricula" || d.tipo === "Matrícula" || d.id === "licencia" || d.tipo === "Licencia de conducir") {
        continue;
      }
      list.push({
        key: `doc-${d.id}`,
        kind: "customDoc",
        docId: d.id,
        tipoDoc: d.tipo || "Documento",
        nombre: d.nombre,
        Icon: Tag,
        record: d,
        registrado: true,
        estado: d.estado || "Al día",
        numeroReferencia: d.numeroReferencia || "",
        entidad: d.entidad || "",
        fechaVencimiento: d.fechaVencimiento || "",
        notas: d.notas || "",
        diasAviso: 30,
        fuenteLabel: "Documento del vehículo",
        removable: true,
      });
    }

    return list.map((item) => ({
      ...item,
      eval: evaluarEstadoEtiqueta(item),
    }));
  }, [activo, seguros, renovaciones, vehiculosCount]);

  const alDiaCount = etiquetas.filter((e) => e.eval.alDia).length;

  const abrirEtiqueta = (item) => {
    if (selectedKey === item.key) {
      setSelectedKey(null);
      setEditor(null);
      setError(null);
      return;
    }
    setSelectedKey(item.key);
    setError(null);
    setEditor({
      mode: "existing",
      item,
      nombre: item.nombre,
      estado: item.registrado ? item.estado : item.kind === "customDoc" ? "Al día" : "Activo",
      numeroReferencia: item.numeroReferencia || "",
      entidad: item.entidad || "",
      fechaInicio: item.fechaInicio || todayStr(),
      fechaVencimiento: item.fechaVencimiento || "",
      notas: item.notas || "",
    });
  };

  const abrirNuevoDocumento = () => {
    if (selectedKey === "__new__") {
      setSelectedKey(null);
      setEditor(null);
      setError(null);
      return;
    }
    setSelectedKey("__new__");
    setError(null);
    setEditor({
      mode: "new",
      nombre: "",
      estado: "Al día",
      numeroReferencia: "",
      entidad: "",
      fechaVencimiento: "",
      notas: "",
    });
  };

  const cerrarEditor = () => {
    setSelectedKey(null);
    setEditor(null);
    setError(null);
  };

  const guardarEditor = async () => {
    if (!editor) return;
    setError(null);

    if (editor.mode === "new") {
      if (!activo?.id) {
        onRequireRegistroVehiculo?.();
        return;
      }
      const nombreTrim = editor.nombre.trim();
      if (!nombreTrim) {
        setError("Escribe el nombre del documento o requisito (ej. Extintor y triángulo).");
        return;
      }
      setSaving(true);
      try {
        const actuales = Array.isArray(activo.documentosVehiculo) ? activo.documentosVehiculo : [];
        const nuevo = {
          id: `doc_${Date.now()}`,
          nombre: nombreTrim,
          tipo: "Documento",
          estado: editor.estado || "Al día",
          numeroReferencia: editor.numeroReferencia.trim(),
          entidad: editor.entidad.trim(),
          fechaVencimiento: editor.fechaVencimiento || null,
          notas: editor.notas.trim(),
        };
        await updateActivo(activo.id, { documentosVehiculo: [...actuales, nuevo] });
        cerrarEditor();
      } catch (err) {
        setError(err.message || String(err));
      } finally {
        setSaving(false);
      }
      return;
    }

    const { item } = editor;
    setSaving(true);
    try {
      if (item.kind === "seguro") {
        const nombrePoliza =
          editor.nombre.trim() || `Seguro de vehículo${nombreVehiculo ? ` - ${nombreVehiculo}` : ""}`;
        if (item.record?.id) {
          await updateSeguro(item.record.id, {
            estado: editor.estado,
            numeroPoliza: editor.numeroReferencia.trim(),
            entidadName: editor.entidad.trim() || item.record.entidadName || "",
            fechaVencimiento: editor.fechaVencimiento || null,
            notas: editor.notas.trim(),
            ...(activo?.id && !item.record.activoId ? { activoId: activo.id, activoNombre: activo.nombre || "" } : {}),
          });
        } else {
          await addSeguro({
            nombre: nombrePoliza === "Póliza de seguro" && nombreVehiculo ? `Seguro - ${nombreVehiculo}` : nombrePoliza,
            tipo: "Vehículo",
            entidadId: null,
            entidadName: editor.entidad.trim(),
            activoId: activo?.id || null,
            activoNombre: activo?.nombre || nombreVehiculo || "",
            numeroPoliza: editor.numeroReferencia.trim(),
            fechaInicio: editor.fechaInicio || todayStr(),
            fechaVencimiento: editor.fechaVencimiento || null,
            primaMonto: null,
            primaFrecuencia: "Anual",
            diasAviso: 30,
            estado: editor.estado || "Activo",
            notas: editor.notas.trim(),
          });
        }
      } else if (item.kind === "renovacion") {
        if (item.record?.id) {
          await updateRenovacion(item.record.id, {
            estado: editor.estado,
            numeroReferencia: editor.numeroReferencia.trim(),
            entidadName: editor.entidad.trim() || item.record.entidadName || "",
            fechaVencimiento: editor.fechaVencimiento || null,
            notas: editor.notas.trim(),
            ...(activo?.id && !item.record.activoId && item.tipoRenovacion !== "Licencia de conducir"
              ? { activoId: activo.id, activoNombre: activo.nombre || "" }
              : {}),
          });
        } else {
          const nombreDefault =
            item.tipoRenovacion === "Licencia de conducir"
              ? "Licencia de conducir"
              : `${item.tipoRenovacion}${nombreVehiculo ? ` - ${nombreVehiculo}` : ""}`;
          await addRenovacion({
            nombre: editor.nombre.trim() && editor.nombre.trim() !== item.nombre ? editor.nombre.trim() : nombreDefault,
            tipo: item.tipoRenovacion,
            entidadId: null,
            entidadName: editor.entidad.trim(),
            activoId: item.tipoRenovacion === "Licencia de conducir" ? null : activo?.id || null,
            activoNombre: item.tipoRenovacion === "Licencia de conducir" ? "" : activo?.nombre || nombreVehiculo || "",
            numeroReferencia: editor.numeroReferencia.trim(),
            fechaInicio: editor.fechaInicio || todayStr(),
            fechaVencimiento: editor.fechaVencimiento || null,
            monto: null,
            diasAviso: 30,
            estado: editor.estado || "Activo",
            categoriaGasto: null,
            notas: editor.notas.trim(),
          });
        }
      } else if (item.kind === "customDoc") {
        if (!activo?.id) {
          onRequireRegistroVehiculo?.();
          setSaving(false);
          return;
        }
        const actuales = Array.isArray(activo.documentosVehiculo) ? activo.documentosVehiculo : [];
        const docPayload = {
          id: item.docId,
          nombre: editor.nombre.trim() || item.nombre,
          tipo: item.tipoDoc || "Documento",
          estado: editor.estado || "Al día",
          numeroReferencia: editor.numeroReferencia.trim(),
          entidad: editor.entidad.trim(),
          fechaVencimiento: editor.fechaVencimiento || null,
          notas: editor.notas.trim(),
        };
        const existe = actuales.some((d) => d.id === item.docId);
        const nextDocs = existe ? actuales.map((d) => (d.id === item.docId ? docPayload : d)) : [...actuales, docPayload];
        await updateActivo(activo.id, { documentosVehiculo: nextDocs });
      }
      cerrarEditor();
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const eliminarDocumentoCustom = async () => {
    if (!editor?.item || editor.item.kind !== "customDoc" || !activo?.id) return;
    if (!(await confirm(`¿Quitar la etiqueta "${editor.item.nombre}" de este vehículo?`))) return;
    setSaving(true);
    try {
      const actuales = Array.isArray(activo.documentosVehiculo) ? activo.documentosVehiculo : [];
      const nextDocs = actuales.filter((d) => d.id !== editor.item.docId);
      await updateActivo(activo.id, { documentosVehiculo: nextDocs });
      cerrarEditor();
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const toneStyles = {
    ok: { bg: "var(--sage-bg)", color: "var(--sage)", border: "1px solid var(--sage)" },
    warn: { bg: "var(--amber-bg)", color: "var(--amber)", border: "1px solid var(--amber)" },
    danger: { bg: "var(--stamp-bg)", color: "var(--stamp)", border: "1px solid var(--stamp)" },
    muted: { bg: "var(--line-soft)", color: "var(--ink-soft)", border: "1px solid var(--line)" },
    empty: { bg: "var(--paper)", color: "var(--ink-soft)", border: "1px dashed var(--muted-line)" },
  };

  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 7, flexWrap: "wrap" }}>
        <span style={{ fontSize: 10.5, fontWeight: 600, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
          Documentos y requisitos al día
        </span>
        <span className="despensa-mono" style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
          {alDiaCount}/{etiquetas.length} al día
        </span>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {etiquetas.map((item) => {
          const { tone, statusText } = item.eval;
          const st = toneStyles[tone] || toneStyles.empty;
          const selected = selectedKey === item.key;
          const ItemIcon =
            tone === "danger"
              ? AlertTriangle
              : tone === "warn"
              ? Clock
              : item.Icon || Tag;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => abrirEtiqueta(item)}
              title={`${item.nombre} — ${statusText}. Toca para ver o actualizar`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "4px 9px",
                borderRadius: 6,
                background: st.bg,
                color: st.color,
                border: selected ? "1.5px solid var(--ink)" : st.border,
                fontSize: 11.5,
                lineHeight: 1.25,
                cursor: "pointer",
                textAlign: "left",
                maxWidth: "100%",
              }}
            >
              <ItemIcon size={12} style={{ flexShrink: 0 }} />
              <span style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{item.nombre}</span>
              <span aria-hidden="true" style={{ opacity: 0.65 }}>·</span>
              <span className="despensa-mono" style={{ fontSize: 10.5, fontWeight: 500, whiteSpace: "nowrap" }}>
                {statusText}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={abrirNuevoDocumento}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: "4px 9px",
            borderRadius: 6,
            background: selectedKey === "__new__" ? "var(--ink)" : "transparent",
            color: selectedKey === "__new__" ? "var(--paper)" : "var(--sage)",
            border: "1px dashed var(--sage)",
            fontSize: 11.5,
            fontWeight: 600,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          {selectedKey === "__new__" ? <X size={12} /> : <Plus size={12} />}
          {selectedKey === "__new__" ? "Cerrar" : "Agregar etiqueta"}
        </button>
      </div>

      {editor && (
        <div
          style={{
            marginTop: 9,
            padding: 12,
            borderRadius: 8,
            border: "1px solid var(--line)",
            background: "var(--paper)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
              {editor.mode === "new" ? "Nuevo documento o requisito del vehículo" : editor.item.nombre}
              {editor.mode === "existing" && (
                <span style={{ fontSize: 11, fontWeight: 400, color: "var(--ink-soft)", marginLeft: 8 }}>
                  Sincronizado con {editor.item.fuenteLabel}
                </span>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {editor.mode === "existing" && editor.item.navTab && onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate(editor.item.navTab)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 11,
                    fontWeight: 500,
                    color: "var(--sage)",
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  Ir a {editor.item.fuenteLabel} <ExternalLink size={11} />
                </button>
              )}
              <button
                type="button"
                onClick={cerrarEditor}
                title="Cerrar"
                style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 2 }}
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {!activo?.id && (editor.mode === "new" || editor.item?.kind === "customDoc") ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", fontSize: 12, color: "var(--ink-soft)" }}>
              <span>Registra primero el vehículo en Activos para guardar documentos o etiquetas personalizadas.</span>
              {onRequireRegistroVehiculo && (
                <button
                  type="button"
                  onClick={() => {
                    cerrarEditor();
                    onRequireRegistroVehiculo();
                  }}
                  style={{
                    padding: "6px 11px",
                    fontSize: 11.5,
                    fontWeight: 600,
                    background: "var(--sage)",
                    color: "#fff",
                    border: "none",
                    borderRadius: 7,
                    cursor: "pointer",
                  }}
                >
                  Registrar Honda CR-V 2014
                </button>
              )}
            </div>
          ) : (
            <>
              {editor.mode === "new" && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 8 }}>
                  {SUGERENCIAS_DOCUMENTOS_VEHICULO.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => setEditor({ ...editor, nombre: sug })}
                      style={{
                        padding: "3px 8px",
                        fontSize: 11,
                        borderRadius: 6,
                        border: `1px solid ${editor.nombre === sug ? "var(--sage)" : "var(--line)"}`,
                        background: editor.nombre === sug ? "var(--sage-bg)" : "var(--card)",
                        color: editor.nombre === sug ? "var(--sage)" : "var(--ink-soft)",
                        cursor: "pointer",
                      }}
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              )}

              <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 8, marginBottom: 8 }}>
                {(editor.mode === "new" || editor.item.kind === "customDoc") ? (
                  <input
                    placeholder="Nombre del documento o requisito"
                    value={editor.nombre}
                    onChange={(e) => setEditor({ ...editor, nombre: e.target.value })}
                    style={{ padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5, background: "var(--card)" }}
                  />
                ) : (
                  <input
                    placeholder={editor.item.kind === "seguro" ? "Aseguradora (ej. Seguros Reservas)" : "Institución / entidad (opcional)"}
                    value={editor.entidad}
                    onChange={(e) => setEditor({ ...editor, entidad: e.target.value })}
                    style={{ padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5, background: "var(--card)" }}
                  />
                )}
                <select
                  value={editor.estado}
                  onChange={(e) => setEditor({ ...editor, estado: e.target.value })}
                  style={{ padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5, background: "var(--card)" }}
                >
                  {editor.mode === "new" || editor.item?.kind === "customDoc" ? (
                    <>
                      <option value="Al día">Al día</option>
                      <option value="Por renovar">Por renovar</option>
                      <option value="Vencido">Vencido</option>
                      <option value="Pendiente">Pendiente</option>
                    </>
                  ) : (
                    <>
                      <option value="Activo">Activo (Al día)</option>
                      <option value="Vencido">Vencido</option>
                      <option value="Cancelado">Cancelado</option>
                    </>
                  )}
                </select>
              </div>

              <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                <div>
                  <div style={{ fontSize: 10, color: "var(--ink-soft)", marginBottom: 3 }}>
                    {editor.item?.kind === "seguro" ? "No. de póliza" : "No. de referencia / placa"}
                  </div>
                  <input
                    className="despensa-mono"
                    placeholder="Opcional"
                    value={editor.numeroReferencia}
                    onChange={(e) => setEditor({ ...editor, numeroReferencia: e.target.value })}
                    style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5, background: "var(--card)" }}
                  />
                </div>
                <div>
                  <div style={{ fontSize: 10, color: "var(--ink-soft)", marginBottom: 3 }}>
                    Fecha de vencimiento (opcional)
                  </div>
                  <input
                    type="date"
                    value={editor.fechaVencimiento}
                    onChange={(e) => setEditor({ ...editor, fechaVencimiento: e.target.value })}
                    style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5, background: "var(--card)" }}
                  />
                </div>
              </div>

              <input
                placeholder="Notas (ej. cobertura full, ubicación física, recordatorio)"
                value={editor.notas}
                onChange={(e) => setEditor({ ...editor, notas: e.target.value })}
                style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5, background: "var(--card)", marginBottom: 8 }}
              />

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    onClick={guardarEditor}
                    disabled={saving}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "6px 12px",
                      fontSize: 12,
                      fontWeight: 600,
                      background: "var(--sage)",
                      color: "#fff",
                      border: "none",
                      borderRadius: 7,
                      cursor: saving ? "not-allowed" : "pointer",
                    }}
                  >
                    <Check size={13} /> {saving ? "Guardando…" : "Guardar"}
                  </button>
                  <button
                    type="button"
                    onClick={cerrarEditor}
                    style={{
                      padding: "6px 11px",
                      fontSize: 12,
                      fontWeight: 500,
                      background: "var(--card)",
                      color: "var(--ink-soft)",
                      border: "1px solid var(--line)",
                      borderRadius: 7,
                      cursor: "pointer",
                    }}
                  >
                    Cancelar
                  </button>
                </div>

                {editor.mode === "existing" && editor.item.kind === "customDoc" && editor.item.registrado && (
                  <button
                    type="button"
                    onClick={eliminarDocumentoCustom}
                    disabled={saving}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "5px 9px",
                      fontSize: 11.5,
                      color: "var(--stamp)",
                      background: "transparent",
                      border: "1px solid var(--line)",
                      borderRadius: 6,
                      cursor: "pointer",
                    }}
                  >
                    <Trash2 size={12} /> Quitar
                  </button>
                )}
              </div>

              {error && <div style={{ marginTop: 8, fontSize: 11.5, color: "var(--stamp)" }}>{error}</div>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
