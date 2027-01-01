import React, { useMemo, useState } from "react";
import { Plus, Trash2, X, FileText, Pencil, Check, Landmark, Mail, CreditCard } from "lucide-react";
import { addContrato, deleteContrato, updateContratoEstado, updateContrato } from "../lib/db";
import { confirm } from "../lib/confirm";
import CrudTable, { CrudViewToggle, useIsMobile } from "./CrudTable.jsx";
import ReglaCorreoProveedorFields from "./ReglaCorreoProveedorFields.jsx";
import GmailPagosSyncModal from "./GmailPagosSyncModal.jsx";

export const CONTRATO_TIPOS = [
  "Electricidad",
  "Agua",
  "Gas",
  "Internet",
  "Teléfono",
  "Cable/TV",
  "Alquiler",
  "Seguro",
  "Otro",
];
const ESTADOS = ["Activo", "Inactivo", "Cancelado"];

// Dado el día de facturación y los días de gracia de un contrato, calcula
// el día real en que vence el pago — si se pasa del fin de mes, cae en la
// quincena correspondiente del mes SIGUIENTE (ej. factura el día 30 con 5
// días de gracia vence el día 5 del próximo mes, en su 1ra quincena).
export function diaEfectivoTexto(diaPago, diasGracia) {
  const dia = Number(diaPago) || 0;
  const gracia = Number(diasGracia) || 0;
  if (!dia) return "—";
  const efectivo = dia + gracia;
  if (efectivo <= 30) {
    const quincena = efectivo >= 15 ? "2da quincena" : "1ra quincena";
    return `Día ${efectivo} (${quincena})`;
  }
  const diaProximoMes = efectivo - 30;
  const quincena = diaProximoMes >= 15 ? "2da quincena del próximo mes" : "1ra quincena del próximo mes";
  return `Día ${diaProximoMes} del próximo mes (${quincena})`;
}

// Igual que diaEfectivoTexto, pero devuelve directamente a qué (mes,
// quincena) corresponde el pago para un mes/año dado — útil para reflejar
// el contrato en la quincena correcta del Presupuesto/Checklist.
export function calcularQuincenaEfectivaContrato(diaPago, diasGracia, year, month) {
  const dia = Number(diaPago) || 0;
  const gracia = Number(diasGracia) || 0;
  if (!dia) return null;
  const efectivo = dia + gracia;
  if (efectivo <= 30) {
    return { year, month, quincena: efectivo >= 15 ? "Q2" : "Q1" };
  }
  const diaProximoMes = efectivo - 30;
  let mesSiguiente = month + 1;
  let yearSiguiente = year;
  if (mesSiguiente > 12) {
    mesSiguiente = 1;
    yearSiguiente += 1;
  }
  return { year: yearSiguiente, month: mesSiguiente, quincena: diaProximoMes >= 15 ? "Q2" : "Q1" };
}

// Verifica si un contrato está vigente en un mes/año dado, según sus
// fechas de inicio y fin (si no tiene fecha de fin, se asume activo
// indefinidamente desde su inicio).
export function contratoActivoEnMes(contrato, year, month) {
  if (!contrato) return false;
  const estadoNorm = String(contrato.estado || "Activo").trim().toLowerCase();
  if (estadoNorm !== "activo") return false;
  if (!contrato.fechaInicio) return true;
  const inicioMes = year * 12 + (month - 1);
  const partsIni = String(contrato.fechaInicio).trim().slice(0, 10).split("-").map(Number);
  if (partsIni.length >= 2 && Number.isFinite(partsIni[0]) && Number.isFinite(partsIni[1])) {
    const inicioContrato = partsIni[0] * 12 + (partsIni[1] - 1);
    if (inicioMes < inicioContrato) return false;
  }
  if (contrato.fechaFin) {
    const partsFin = String(contrato.fechaFin).trim().slice(0, 10).split("-").map(Number);
    if (partsFin.length >= 2 && Number.isFinite(partsFin[0]) && Number.isFinite(partsFin[1])) {
      const finContrato = partsFin[0] * 12 + (partsFin[1] - 1);
      if (inicioMes > finContrato) return false;
    }
  }
  return true;
}

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const emptyForm = () => ({
  nombre: "",
  tipo: CONTRATO_TIPOS[0],
  entidadId: "",
  numeroContrato: "",
  montoEstimado: "",
  diaPago: "",
  diasGracia: "",
  fechaInicio: "",
  fechaFin: "",
  estado: "Activo",
  notas: "",
  metodoPago: "",
  tarjetaId: "",
  autoPagoActivo: false,
  autoPagoRemitente: "",
  autoPagoPalabrasClave: "pago, recibo, comprobante",
  autoPagoUsarMontoCorreo: true,
});

function toEditForm(c) {
  const cfg = c.autoPagoCorreo || null;
  return {
    nombre: c.nombre || "",
    tipo: c.tipo || CONTRATO_TIPOS[0],
    entidadId: c.entidadId || "",
    numeroContrato: c.numeroContrato || "",
    montoEstimado: c.montoEstimado != null ? String(c.montoEstimado) : "",
    diaPago: c.diaPago != null ? String(c.diaPago) : "",
    diasGracia: c.diasGracia != null ? String(c.diasGracia) : "",
    fechaInicio: c.fechaInicio || "",
    fechaFin: c.fechaFin || "",
    estado: c.estado || "Activo",
    notas: c.notas || "",
    metodoPago: c.metodoPago || "",
    tarjetaId: c.tarjetaId || "",
    autoPagoActivo: Boolean(cfg?.activo),
    autoPagoRemitente: cfg?.remitente || "",
    autoPagoPalabrasClave: cfg?.palabrasClave || "pago, recibo, comprobante",
    autoPagoUsarMontoCorreo: cfg?.usarMontoCorreo !== false,
    autoPagoMensajesProcesados: Array.isArray(cfg?.mensajesProcesados) ? cfg.mensajesProcesados : [],
    autoPagoUltimoDetectado: cfg?.ultimoPagoDetectado || null,
  };
}

export default function Contratos({
  contratos,
  entidades,
  movimientos,
  tarjetas = [],
  diasCobro = [15, 30],
  seguros = [],
}) {
  const isMobile = useIsMobile();
  const [showForm, setShowForm] = useState(false);
  const [showGmailSync, setShowGmailSync] = useState(false);
  const tarjetasCreditoActivas = useMemo(
    () =>
      (tarjetas || []).filter(
        (t) => t.estado === "Activa" && (t.tipoTarjeta || "Crédito") !== "Débito"
      ),
    [tarjetas]
  );
  const [vistaModo, setVistaModo] = useState(() => {
    try {
      const saved = localStorage.getItem("smart-finance-contratos-vista");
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

  const reglasGmailActivasCount = useMemo(
    () =>
      (contratos || []).filter(
        (c) => c.estado === "Activo" && c.autoPagoCorreo?.activo && c.autoPagoCorreo?.remitente
      ).length,
    [contratos]
  );

  const cambiarVistaModo = (modo) => {
    setVistaModo(modo);
    try {
      localStorage.setItem("smart-finance-contratos-vista", modo);
    } catch {}
  };

  const pagadoPorContrato = useMemo(() => {
    const map = {};
    for (const m of movimientos) {
      if (m.category !== "Pago de servicio" || !m.contratoId) continue;
      map[m.contratoId] = (map[m.contratoId] || 0) + (Number(m.amount) || 0);
    }
    return map;
  }, [movimientos]);

  const totalMensual = useMemo(() => {
    let total = 0;
    for (const c of contratos) {
      if (c.estado !== "Activo" || c.montoEstimado == null) continue;
      total += c.montoEstimado;
    }
    return total;
  }, [contratos]);

  const startEdit = (c) => {
    setEditingId(c.id);
    setEditForm(toEditForm(c));
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(null);
    setEditError(null);
  };

  const construirAutoPagoDesdeForm = (f) => {
    const tarjetaSel =
      f.metodoPago === "Tarjeta de crédito" && f.tarjetaId
        ? tarjetasCreditoActivas.find((t) => t.id === f.tarjetaId) || null
        : null;
    const autoPagoCorreo =
      f.autoPagoActivo || String(f.autoPagoRemitente || "").trim()
        ? {
            activo: Boolean(f.autoPagoActivo),
            remitente: String(f.autoPagoRemitente || "").trim(),
            palabrasClave: String(f.autoPagoPalabrasClave || "").trim(),
            usarMontoCorreo: Boolean(f.autoPagoUsarMontoCorreo),
            mensajesProcesados: Array.isArray(f.autoPagoMensajesProcesados)
              ? f.autoPagoMensajesProcesados
              : [],
            ...(f.autoPagoUltimoDetectado ? { ultimoPagoDetectado: f.autoPagoUltimoDetectado } : {}),
          }
        : null;
    return {
      metodoPago: f.metodoPago || null,
      tarjetaId: tarjetaSel ? tarjetaSel.id : null,
      tarjetaNombre: tarjetaSel ? tarjetaSel.alias || tarjetaSel.nombre || "Tarjeta" : "",
      autoPagoCorreo,
    };
  };

  const handleAdd = async () => {
    const nombre = form.nombre.trim();
    if (!nombre) {
      setFormError("Ingresa un nombre para el contrato");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const entidad = entidades.find((e) => e.docId === form.entidadId);
      const pagoCfg = construirAutoPagoDesdeForm(form);
      await addContrato({
        nombre,
        tipo: form.tipo,
        entidadId: form.entidadId || null,
        entidadName: entidad ? entidad.name : "",
        numeroContrato: form.numeroContrato.trim(),
        montoEstimado: parseFloat(form.montoEstimado) || null,
        diaPago: parseInt(form.diaPago, 10) || null,
        diasGracia: parseInt(form.diasGracia, 10) || 0,
        fechaInicio: form.fechaInicio || null,
        fechaFin: form.fechaFin || null,
        estado: form.estado,
        notas: form.notas.trim(),
        ...pagoCfg,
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
    setEditSaving(true);
    setEditError(null);
    try {
      const entidad = entidades.find((e) => e.docId === editForm.entidadId);
      const pagoCfg = construirAutoPagoDesdeForm(editForm);
      await updateContrato(editingId, {
        ...(editForm.nombre?.trim() ? { nombre: editForm.nombre.trim() } : {}),
        tipo: editForm.tipo,
        entidadId: editForm.entidadId || null,
        entidadName: entidad ? entidad.name : "",
        numeroContrato: editForm.numeroContrato.trim(),
        montoEstimado: parseFloat(editForm.montoEstimado) || null,
        diaPago: parseInt(editForm.diaPago, 10) || null,
        diasGracia: parseInt(editForm.diasGracia, 10) || 0,
        fechaInicio: editForm.fechaInicio || null,
        fechaFin: editForm.fechaFin || null,
        estado: editForm.estado,
        notas: editForm.notas.trim(),
        ...pagoCfg,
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
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
        <select
          value={editForm.tipo}
          onChange={(e) => setEditForm({ ...editForm, tipo: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          {CONTRATO_TIPOS.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <select
          value={editForm.entidadId}
          onChange={(e) => setEditForm({ ...editForm, entidadId: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          <option value="">Entidad (opcional)</option>
          {entidades.map((e) => (
            <option key={e.docId} value={e.docId}>{e.name}</option>
          ))}
        </select>
      </div>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
        <input
          placeholder="No. de contrato/cuenta"
          value={editForm.numeroContrato}
          onChange={(e) => setEditForm({ ...editForm, numeroContrato: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <input
          className="despensa-mono"
          type="number"
          step="0.01"
          placeholder="Monto estimado"
          value={editForm.montoEstimado}
          onChange={(e) => setEditForm({ ...editForm, montoEstimado: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <input
          className="despensa-mono"
          type="number"
          min="1"
          max="31"
          placeholder="Día de pago"
          value={editForm.diaPago}
          onChange={(e) => setEditForm({ ...editForm, diaPago: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <input
          className="despensa-mono"
          type="number"
          min="0"
          max="30"
          placeholder="Días de gracia"
          value={editForm.diasGracia}
          onChange={(e) => setEditForm({ ...editForm, diasGracia: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <div>
          <label style={{ fontSize: 11, color: "var(--ink-soft)" }}>Inicio del servicio</label>
          <input
            type="date"
            value={editForm.fechaInicio}
            onChange={(e) => setEditForm({ ...editForm, fechaInicio: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
        </div>
        <div>
          <label style={{ fontSize: 11, color: "var(--ink-soft)" }}>Fin del servicio (opcional)</label>
          <input
            type="date"
            value={editForm.fechaFin}
            onChange={(e) => setEditForm({ ...editForm, fechaFin: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
        </div>
      </div>
      <div style={{ marginBottom: 8 }}>
        <select
          value={editForm.estado}
          onChange={(e) => setEditForm({ ...editForm, estado: e.target.value })}
          style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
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
      <ReglaCorreoProveedorFields
        mostrarMetodoPago
        metodoPago={editForm.metodoPago}
        tarjetaId={editForm.tarjetaId}
        tarjetasCredito={tarjetasCreditoActivas}
        onChangeMetodoPago={(val) =>
          setEditForm({
            ...editForm,
            metodoPago: val,
            tarjetaId: val === "Tarjeta de crédito" ? editForm.tarjetaId : "",
          })
        }
        onChangeTarjetaId={(val) => setEditForm({ ...editForm, tarjetaId: val })}
        activo={editForm.autoPagoActivo}
        remitente={editForm.autoPagoRemitente}
        palabrasClave={editForm.autoPagoPalabrasClave}
        usarMontoCorreo={editForm.autoPagoUsarMontoCorreo}
        montoReferencia={editForm.montoEstimado}
        onChangeRegla={(r) =>
          setEditForm({
            ...editForm,
            autoPagoActivo: r.activo,
            autoPagoRemitente: r.remitente,
            autoPagoPalabrasClave: r.palabrasClave,
            autoPagoUsarMontoCorreo: r.usarMontoCorreo,
          })
        }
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

  return (
    <div>
      {contratos.length > 0 && (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", marginBottom: 16, display: "inline-flex", gap: 6, alignItems: "baseline" }}>
          <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>Costo mensual estimado (activos):</span>
          <span className="despensa-mono" style={{ fontSize: 15, fontWeight: 600 }}>{formatMoney(totalMensual)}</span>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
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
            {showForm ? "Cancelar" : "Agregar contrato"}
          </button>
          <button
            type="button"
            onClick={() => setShowGmailSync(true)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 13px",
              fontSize: 12.5,
              fontWeight: 600,
              background: "var(--card)",
              color: "var(--ink)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              cursor: "pointer",
            }}
            title="Buscar recibos de pago enviados por tus proveedores en Gmail"
          >
            <Mail size={14} style={{ color: "var(--sage)" }} />
            Sincronizar Gmail
            {reglasGmailActivasCount > 0 && (
              <span className="despensa-mono" style={{ fontSize: 11, color: "var(--sage)" }}>
                ({reglasGmailActivasCount})
              </span>
            )}
          </button>
        </div>
        <CrudViewToggle mode={vistaModo} onChange={cambiarVistaModo} />
      </div>

      {showForm && (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 8, marginBottom: 8 }}>
            <input
              autoFocus
              placeholder="Nombre, ej. Luz - EDESUR"
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <select
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              {CONTRATO_TIPOS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <select
              value={form.entidadId}
              onChange={(e) => setForm({ ...form, entidadId: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              <option value="">Entidad (opcional)</option>
              {entidades.map((e) => (
                <option key={e.docId} value={e.docId}>{e.name}</option>
              ))}
            </select>
            <input
              placeholder="No. de contrato/cuenta (opcional)"
              value={form.numeroContrato}
              onChange={(e) => setForm({ ...form, numeroContrato: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              placeholder="Monto estimado"
              value={form.montoEstimado}
              onChange={(e) => setForm({ ...form, montoEstimado: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              className="despensa-mono"
              type="number"
              min="1"
              max="31"
              placeholder="Día de pago"
              value={form.diaPago}
              onChange={(e) => setForm({ ...form, diaPago: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              className="despensa-mono"
              type="number"
              min="0"
              max="30"
              placeholder="Días de gracia"
              value={form.diasGracia}
              onChange={(e) => setForm({ ...form, diasGracia: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <div>
              <label style={{ fontSize: 11, color: "var(--ink-soft)" }}>Inicio del servicio</label>
              <input
                type="date"
                value={form.fechaInicio}
                onChange={(e) => setForm({ ...form, fechaInicio: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
            </div>
            <div>
              <label style={{ fontSize: 11, color: "var(--ink-soft)" }}>Fin del servicio (opcional)</label>
              <input
                type="date"
                value={form.fechaFin}
                onChange={(e) => setForm({ ...form, fechaFin: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
            </div>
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

          <ReglaCorreoProveedorFields
            mostrarMetodoPago
            metodoPago={form.metodoPago}
            tarjetaId={form.tarjetaId}
            tarjetasCredito={tarjetasCreditoActivas}
            onChangeMetodoPago={(val) =>
              setForm({
                ...form,
                metodoPago: val,
                tarjetaId: val === "Tarjeta de crédito" ? form.tarjetaId : "",
              })
            }
            onChangeTarjetaId={(val) => setForm({ ...form, tarjetaId: val })}
            activo={form.autoPagoActivo}
            remitente={form.autoPagoRemitente}
            palabrasClave={form.autoPagoPalabrasClave}
            usarMontoCorreo={form.autoPagoUsarMontoCorreo}
            montoReferencia={form.montoEstimado}
            onChangeRegla={(r) =>
              setForm({
                ...form,
                autoPagoActivo: r.activo,
                autoPagoRemitente: r.remitente,
                autoPagoPalabrasClave: r.palabrasClave,
                autoPagoUsarMontoCorreo: r.usarMontoCorreo,
              })
            }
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
            {saving ? "Guardando…" : "Guardar contrato"}
          </button>
          {formError && (
            <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>{formError}</div>
          )}
        </div>
      )}

      {contratos.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          Todavía no registraste ningún contrato.
        </div>
      ) : !isMobile && vistaModo === "tabla" ? (
        <CrudTable
          rows={contratos}
          columns={[
            {
              key: "no",
              label: "No.",
              mono: true,
              render: (_c, idx) => <span style={{ color: "var(--ink-soft)", fontWeight: 600 }}>{idx + 1}</span>,
            },
            {
              key: "nombre",
              label: "Contrato / Servicio",
              wrap: true,
              render: (c) => (
                <div>
                  <div style={{ fontWeight: 600, color: "var(--ink)" }}>{c.nombre}</div>
                  {(c.autoPagoCorreo?.activo || c.tarjetaNombre || c.metodoPago) && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 2, fontSize: 10.5, color: "var(--ink-soft)" }}>
                      {c.autoPagoCorreo?.activo && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: "var(--sage)", fontWeight: 600 }}>
                          <Mail size={10} /> Gmail ({c.autoPagoCorreo.remitente || "activo"})
                        </span>
                      )}
                      {(c.tarjetaNombre || c.metodoPago) && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                          <CreditCard size={10} /> {c.tarjetaNombre || c.metodoPago}
                        </span>
                      )}
                    </div>
                  )}
                  {c.notas && <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>{c.notas}</div>}
                </div>
              ),
            },
            {
              key: "tipo",
              label: "Tipo / Entidad",
              render: (c) => (
                <div>
                  <div style={{ fontWeight: 500 }}>{c.tipo}</div>
                  {c.entidadName && <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>{c.entidadName}</div>}
                </div>
              ),
            },
            {
              key: "monto",
              label: "Monto est.",
              align: "right",
              mono: true,
              render: (c) => (c.montoEstimado != null ? formatMoney(c.montoEstimado) : "—"),
            },
            {
              key: "vence",
              label: "Día / Vence",
              wrap: true,
              render: (c) => (c.diaPago ? diaEfectivoTexto(c.diaPago, c.diasGracia) : "—"),
            },
            {
              key: "numeroContrato",
              label: "No. Contrato",
              mono: true,
              render: (c) => c.numeroContrato || "—",
            },
            {
              key: "estado",
              label: "Estado",
              align: "center",
              render: (c) => <EstadoBadge estado={c.estado} onChange={(estado) => updateContratoEstado(c.id, estado)} />,
            },
          ]}
          onEdit={(c) => startEdit(c)}
          onDelete={async (c) => {
            if (await confirm("¿Eliminar este contrato?")) deleteContrato(c.id);
          }}
          isRowExpanded={(c) => editingId === c.id}
          renderExpandedRow={() => renderEditForm()}
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {contratos.map((c) => (
            <div key={c.id} data-record-id={c.id} style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "12px 14px" }}>
              {editingId === c.id ? (
                renderEditForm()
              ) : (
                <>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <FileText size={14} style={{ color: "var(--ink-soft)" }} />
                        <span style={{ fontSize: 14, fontWeight: 500 }}>{c.nombre}</span>
                        <EstadoBadge estado={c.estado} onChange={(estado) => updateContratoEstado(c.id, estado)} />
                      </div>
                      <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 3, display: "flex", alignItems: "center", gap: 5 }}>
                        {c.tipo}
                        {c.entidadName && (
                          <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                            · <Landmark size={11} /> {c.entidadName}
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 2, flexShrink: 0 }}>
                      <button
                        onClick={() => startEdit(c)}
                        title="Editar contrato"
                        style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", color: "var(--ink-soft)", border: "none", borderRadius: 6, cursor: "pointer" }}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={async () => {
                          if (await confirm("¿Eliminar este contrato?")) deleteContrato(c.id);
                        }}
                        title="Eliminar contrato"
                        style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", color: "var(--stamp)", border: "none", borderRadius: 6, cursor: "pointer" }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(100px, 1fr))", gap: 10 }}>
                    <Field label="Monto estimado" value={c.montoEstimado != null ? formatMoney(c.montoEstimado) : "—"} />
                    <Field label="Día de pago" value={c.diaPago || "—"} />
                    <Field label="Días de gracia" value={c.diasGracia || "0"} />
                    <Field
                      label="Vence realmente el"
                      value={c.diaPago ? diaEfectivoTexto(c.diaPago, c.diasGracia) : "—"}
                    />
                    <Field label="No. contrato" value={c.numeroContrato || "—"} />
                  </div>

                  {pagadoPorContrato[c.id] > 0 && (
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
                      <Field label="Total pagado (histórico)" value={<span style={{ color: "var(--sage)" }}>{formatMoney(pagadoPorContrato[c.id])}</span>} />
                    </div>
                  )}

                  {(c.autoPagoCorreo?.activo || c.tarjetaNombre || c.metodoPago) && (
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--line-soft)", fontSize: 11.5, color: "var(--ink-soft)" }}>
                      {c.autoPagoCorreo?.activo && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--sage)", fontWeight: 600 }}>
                          <Mail size={12} /> Detección Gmail: {c.autoPagoCorreo.remitente || "activa"}
                        </span>
                      )}
                      {(c.tarjetaNombre || c.metodoPago) && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <CreditCard size={12} /> {c.tarjetaNombre || c.metodoPago}
                        </span>
                      )}
                    </div>
                  )}

                  {c.notas && (
                    <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 8, borderTop: "1px solid var(--line-soft)", paddingTop: 8 }}>
                      {c.notas}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <GmailPagosSyncModal
        open={showGmailSync}
        onClose={() => setShowGmailSync(false)}
        contratos={contratos}
        seguros={seguros}
        movimientos={movimientos}
        tarjetas={tarjetas}
        diasCobro={diasCobro}
      />
    </div>
  );
}

function Field({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: 10, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>{label}</div>
      <div className="despensa-mono" style={{ fontSize: 13, marginTop: 2 }}>{value}</div>
    </div>
  );
}

function EstadoBadge({ estado, onChange }) {
  const colors = {
    Activo: { bg: "var(--sage-bg)", color: "var(--sage)" },
    Inactivo: { bg: "var(--line-soft)", color: "var(--ink-soft)" },
    Cancelado: { bg: "var(--stamp-bg)", color: "var(--stamp)" },
  };
  const c = colors[estado] || colors.Activo;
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
