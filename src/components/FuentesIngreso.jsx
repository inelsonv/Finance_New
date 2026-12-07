import React, { useMemo, useState } from "react";
import { Plus, Trash2, X, Briefcase, Pencil, Check, Landmark, Gift, Award, Calendar } from "lucide-react";
import { addFuenteIngreso, deleteFuenteIngreso, updateFuenteIngresoEstado, updateFuenteIngreso, addIngresoPuntual, deleteIngresoPuntual, marcarIngresoPuntualRecibido } from "../lib/db";
import { calcularDeduccionesLey } from "../lib/deduccionesLey";
import {
  MESES_NOMBRES_INGRESO,
  obtenerConfigBeneficiosFuente,
  calcularResumenFuenteIngreso,
  calcularPresupuestoIngresosAnual,
  formatearQuincenaLegible,
} from "../lib/presupuestoIngreso";
import { confirm } from "../lib/confirm";
import CrudTable, { CrudViewToggle, useIsMobile } from "./CrudTable.jsx";

export const FUENTE_TIPOS = ["Salario", "Freelance", "Negocio propio", "Renta", "Otro"];
const TIPOS_INGRESO_PUNTUAL = ["Bonificación", "Regalía Pascual", "Bono Vacacional", "Comisión", "Otro"];
export const FRECUENCIAS_INGRESO = ["Semanal", "Quincenal", "Mensual", "Anual", "Único"];
const ESTADOS = ["Activo", "Inactivo"];

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

const emptyForm = () => ({
  nombre: "",
  tipo: FUENTE_TIPOS[0],
  entidadId: "",
  montoEsperado: "",
  frecuencia: FRECUENCIAS_INGRESO[1],
  diaPago: "15 y 30",
  estado: "Activo",
  notas: "",
  codigoEmpleado: "",
  diasVacacionesAnuales: "",
  aplicaDeduccionesLey: false,
  aplicaDobleSueldo: true,
  mesDobleSueldo: "12",
  diaDobleSueldo: "15",
  montoDobleSueldo: "",
  aplicaBonificacion: true,
  mesBonificacion: "4",
  diaBonificacion: "20",
  diasBonificacion: "45",
  montoBonificacion: "",
});

function toEditForm(f) {
  const cfg = obtenerConfigBeneficiosFuente(f);
  return {
    nombre: f.nombre || "",
    tipo: f.tipo || FUENTE_TIPOS[0],
    entidadId: f.entidadId || "",
    montoEsperado: f.montoEsperado != null ? String(f.montoEsperado) : "",
    frecuencia: f.frecuencia || FRECUENCIAS_INGRESO[1],
    diaPago: f.diaPago || "",
    estado: f.estado || "Activo",
    notas: f.notas || "",
    codigoEmpleado: f.codigoEmpleado || "",
    diasVacacionesAnuales: f.diasVacacionesAnuales != null ? String(f.diasVacacionesAnuales) : "",
    aplicaDeduccionesLey: !!f.aplicaDeduccionesLey,
    aplicaDobleSueldo: cfg.aplicaDobleSueldo,
    mesDobleSueldo: String(cfg.mesDobleSueldo),
    diaDobleSueldo: String(cfg.diaDobleSueldo),
    montoDobleSueldo: f.montoDobleSueldo != null ? String(f.montoDobleSueldo) : "",
    aplicaBonificacion: cfg.aplicaBonificacion,
    mesBonificacion: String(cfg.mesBonificacion),
    diaBonificacion: String(cfg.diaBonificacion),
    diasBonificacion: String(cfg.diasBonificacion),
    montoBonificacion: f.montoBonificacion != null ? String(f.montoBonificacion) : "",
  };
}

function previewFuenteDesdeForm(fObj, year, diasCobro) {
  return calcularResumenFuenteIngreso(
    {
      nombre: fObj.nombre,
      tipo: fObj.tipo,
      montoEsperado: parseFloat(fObj.montoEsperado) || 0,
      frecuencia: fObj.frecuencia,
      aplicaDeduccionesLey: fObj.aplicaDeduccionesLey,
      aplicaDobleSueldo: fObj.aplicaDobleSueldo,
      mesDobleSueldo: parseInt(fObj.mesDobleSueldo, 10) || 12,
      diaDobleSueldo: parseInt(fObj.diaDobleSueldo, 10) || 15,
      montoDobleSueldo: parseFloat(fObj.montoDobleSueldo) || null,
      aplicaBonificacion: fObj.aplicaBonificacion,
      mesBonificacion: parseInt(fObj.mesBonificacion, 10) || undefined,
      diaBonificacion: parseInt(fObj.diaBonificacion, 10) || undefined,
      diasBonificacion: parseFloat(fObj.diasBonificacion) || 45,
      montoBonificacion: parseFloat(fObj.montoBonificacion) || null,
    },
    year,
    diasCobro
  );
}

export default function FuentesIngreso({
  fuentes = [],
  entidades = [],
  movimientos = [],
  ingresosPuntuales = [],
  diasCobro = [15, 30],
  vacaciones = [],
}) {
  const isMobile = useIsMobile();
  const currentYear = new Date().getFullYear();
  const [showForm, setShowForm] = useState(false);
  const [bonifFechaManual, setBonifFechaManual] = useState(false);
  const [vistaModo, setVistaModo] = useState(() => {
    try {
      const saved = localStorage.getItem("smart-finance-ingresos-vista");
      if (saved === "tabla" || saved === "tarjetas") return saved;
    } catch {}
    return "tabla";
  });
  const [bonosAbiertoId, setBonosAbiertoId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState(null);
  const [editSaving, setEditSaving] = useState(false);

  const cambiarVistaModo = (modo) => {
    setVistaModo(modo);
    try {
      localStorage.setItem("smart-finance-ingresos-vista", modo);
    } catch {}
  };

  const [agregandoPuntualId, setAgregandoPuntualId] = useState(null);
  const [puntualTipo, setPuntualTipo] = useState(TIPOS_INGRESO_PUNTUAL[0]);
  const [puntualMonto, setPuntualMonto] = useState("");
  const [puntualFecha, setPuntualFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [puntualNotas, setPuntualNotas] = useState("");
  const [puntualError, setPuntualError] = useState(null);
  const [puntualSaving, setPuntualSaving] = useState(false);
  const [recibiendoId, setRecibiendoId] = useState(null);

  const puntualesPorFuente = useMemo(() => {
    const map = {};
    for (const ip of ingresosPuntuales || []) {
      if (!map[ip.fuenteIngresoId]) map[ip.fuenteIngresoId] = [];
      map[ip.fuenteIngresoId].push(ip);
    }
    return map;
  }, [ingresosPuntuales]);

  const resumenAnual = useMemo(() => {
    return calcularPresupuestoIngresosAnual({
      fuentesIngreso: fuentes,
      ingresosPuntuales,
      vacaciones,
      year: currentYear,
      diasCobro,
    });
  }, [fuentes, ingresosPuntuales, vacaciones, currentYear, diasCobro]);

  const resumenPorFuente = useMemo(() => {
    const map = {};
    for (const f of fuentes || []) {
      map[f.id] = calcularResumenFuenteIngreso(f, currentYear, diasCobro);
    }
    return map;
  }, [fuentes, currentYear, diasCobro]);

  const abrirAgregarPuntual = (fuenteId, preset = null) => {
    setAgregandoPuntualId(fuenteId);
    setPuntualTipo(preset?.tipo || TIPOS_INGRESO_PUNTUAL[0]);
    setPuntualMonto(preset?.monto != null ? String(preset.monto) : "");
    setPuntualFecha(preset?.fecha || new Date().toISOString().slice(0, 10));
    setPuntualNotas(preset?.notas || "");
    setPuntualError(null);
  };

  const guardarPuntual = async (fuente) => {
    const montoNum = parseFloat(puntualMonto);
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      setPuntualError("Ingresa un monto válido");
      return;
    }
    setPuntualSaving(true);
    setPuntualError(null);
    try {
      await addIngresoPuntual({
        fuenteIngresoId: fuente.id,
        fuenteIngresoNombre: fuente.nombre,
        tipo: puntualTipo,
        monto: montoNum,
        fecha: puntualFecha,
        notas: puntualNotas.trim(),
      });
      setAgregandoPuntualId(null);
    } catch (err) {
      setPuntualError(err.message || String(err));
    } finally {
      setPuntualSaving(false);
    }
  };

  const recibirPuntual = async (ip) => {
    if (!(await confirm(`¿Confirmar que recibiste ${ip.tipo} por ${formatMoney(ip.monto)}? Se registrará como ingreso y no se podrá revertir.`))) return;
    setRecibiendoId(ip.id);
    try {
      await marcarIngresoPuntualRecibido(ip.id, ip);
    } finally {
      setRecibiendoId(null);
    }
  };

  const recibidoPorFuente = useMemo(() => {
    const map = {};
    for (const m of movimientos) {
      if (m.type !== "Ingreso" || !m.fuenteIngresoId) continue;
      map[m.fuenteIngresoId] = (map[m.fuenteIngresoId] || 0) + (Number(m.amount) || 0);
    }
    return map;
  }, [movimientos]);

  const startEdit = (f) => {
    setEditingId(f.id);
    setEditForm(toEditForm(f));
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(null);
    setEditError(null);
  };

  const handleAddNombreChange = (val) => {
    const esBellon = /bell[oó]n/i.test(val);
    setForm((prev) => ({
      ...prev,
      nombre: val,
      ...(esBellon && !bonifFechaManual ? { mesBonificacion: "7", diaBonificacion: "30" } : {}),
    }));
  };

  const handleAdd = async () => {
    const nombre = form.nombre.trim();
    if (!nombre) {
      setFormError("Ingresa un nombre para la fuente de ingreso");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const entidad = entidades.find((e) => e.docId === form.entidadId);
      const esSalario = form.tipo === "Salario" || form.aplicaDeduccionesLey;
      await addFuenteIngreso({
        nombre,
        tipo: form.tipo,
        entidadId: form.entidadId || null,
        entidadName: entidad ? entidad.name : "",
        montoEsperado: parseFloat(form.montoEsperado) || null,
        frecuencia: form.frecuencia,
        diaPago: form.diaPago.trim(),
        estado: form.estado,
        notas: form.notas.trim(),
        codigoEmpleado: form.codigoEmpleado.trim(),
        diasVacacionesAnuales: parseInt(form.diasVacacionesAnuales, 10) || null,
        aplicaDeduccionesLey: form.aplicaDeduccionesLey,
        aplicaDobleSueldo: esSalario ? Boolean(form.aplicaDobleSueldo) : false,
        mesDobleSueldo: esSalario ? (parseInt(form.mesDobleSueldo, 10) || 12) : null,
        diaDobleSueldo: esSalario ? (parseInt(form.diaDobleSueldo, 10) || 15) : null,
        montoDobleSueldo: esSalario && parseFloat(form.montoDobleSueldo) > 0 ? parseFloat(form.montoDobleSueldo) : null,
        aplicaBonificacion: esSalario ? Boolean(form.aplicaBonificacion) : false,
        mesBonificacion: esSalario ? (parseInt(form.mesBonificacion, 10) || (/bell[oó]n/i.test(nombre) ? 7 : 4)) : null,
        diaBonificacion: esSalario ? (parseInt(form.diaBonificacion, 10) || (/bell[oó]n/i.test(nombre) ? 30 : 20)) : null,
        diasBonificacion: esSalario ? (parseFloat(form.diasBonificacion) || 45) : null,
        montoBonificacion: esSalario && parseFloat(form.montoBonificacion) > 0 ? parseFloat(form.montoBonificacion) : null,
      });
      setForm(emptyForm());
      setBonifFechaManual(false);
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
      const esSalario = editForm.tipo === "Salario" || editForm.aplicaDeduccionesLey;
      const nombreTrim = (editForm.nombre || "").trim();
      await updateFuenteIngreso(editingId, {
        ...(nombreTrim ? { nombre: nombreTrim } : {}),
        tipo: editForm.tipo,
        entidadId: editForm.entidadId || null,
        entidadName: entidad ? entidad.name : "",
        montoEsperado: parseFloat(editForm.montoEsperado) || null,
        frecuencia: editForm.frecuencia,
        diaPago: editForm.diaPago.trim(),
        estado: editForm.estado,
        notas: editForm.notas.trim(),
        codigoEmpleado: editForm.codigoEmpleado.trim(),
        diasVacacionesAnuales: parseInt(editForm.diasVacacionesAnuales, 10) || null,
        aplicaDeduccionesLey: editForm.aplicaDeduccionesLey,
        aplicaDobleSueldo: esSalario ? Boolean(editForm.aplicaDobleSueldo) : false,
        mesDobleSueldo: esSalario ? (parseInt(editForm.mesDobleSueldo, 10) || 12) : null,
        diaDobleSueldo: esSalario ? (parseInt(editForm.diaDobleSueldo, 10) || 15) : null,
        montoDobleSueldo: esSalario && parseFloat(editForm.montoDobleSueldo) > 0 ? parseFloat(editForm.montoDobleSueldo) : null,
        aplicaBonificacion: esSalario ? Boolean(editForm.aplicaBonificacion) : false,
        mesBonificacion: esSalario ? (parseInt(editForm.mesBonificacion, 10) || (/bell[oó]n/i.test(nombreTrim) ? 7 : 4)) : null,
        diaBonificacion: esSalario ? (parseInt(editForm.diaBonificacion, 10) || (/bell[oó]n/i.test(nombreTrim) ? 30 : 20)) : null,
        diasBonificacion: esSalario ? (parseFloat(editForm.diasBonificacion) || 45) : null,
        montoBonificacion: esSalario && parseFloat(editForm.montoBonificacion) > 0 ? parseFloat(editForm.montoBonificacion) : null,
      });
      cancelEdit();
    } catch (err) {
      setEditError(err.message || String(err));
    } finally {
      setEditSaving(false);
    }
  };

  const renderBeneficiosConfigSection = (fObj, updateField, onBonifTouch = null) => {
    const esSalario = fObj.tipo === "Salario" || fObj.aplicaDeduccionesLey;
    if (!esSalario) return null;
    const preview = previewFuenteDesdeForm(fObj, currentYear, diasCobro);

    return (
      <div
        style={{
          background: "var(--paper)",
          border: "1px solid var(--line)",
          borderRadius: 9,
          padding: "10px 12px",
          marginBottom: 10,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6 }}>
          <Calendar size={13} style={{ color: "var(--sage)" }} />
          <span>Beneficios Anuales y Fechas de Pago</span>
        </div>

        {/* Doble Sueldo / Regalía Pascual */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 600, color: "var(--ink)", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={Boolean(fObj.aplicaDobleSueldo)}
              onChange={(e) => updateField({ aplicaDobleSueldo: e.target.checked })}
            />
            Calcular Doble Sueldo (Regalía Pascual · 0% ITBIS ni retenciones TSS/ISR)
          </label>
          {fObj.aplicaDobleSueldo && (
            <>
              <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.1fr 0.7fr 1.2fr", gap: 6 }}>
                <select
                  value={fObj.mesDobleSueldo}
                  onChange={(e) => updateField({ mesDobleSueldo: e.target.value })}
                  style={{ padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12, background: "var(--card)" }}
                >
                  {MESES_NOMBRES_INGRESO.map((mName, idx) => (
                    <option key={mName} value={String(idx + 1)}>{mName}</option>
                  ))}
                </select>
                <input
                  className="despensa-mono"
                  type="number"
                  min="1"
                  max="31"
                  placeholder="Día (15)"
                  value={fObj.diaDobleSueldo}
                  onChange={(e) => updateField({ diaDobleSueldo: e.target.value })}
                  style={{ padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12 }}
                />
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Monto opcional (auto 1 mes)"
                  value={fObj.montoDobleSueldo}
                  onChange={(e) => updateField({ montoDobleSueldo: e.target.value })}
                  style={{ padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12 }}
                />
              </div>
              {preview.dobleSueldo && (
                <div style={{ fontSize: 11, color: "var(--sage)", background: "rgba(16, 185, 129, 0.08)", borderRadius: 6, padding: "6px 8px", lineHeight: 1.45 }}>
                  <div>
                    <strong>Doble sueldo ({preview.dobleSueldo.fechaEtiqueta}):</strong> {formatMoney(preview.dobleSueldo.monto)} · Sin ITBIS, TSS ni ISR
                  </div>
                  <div>
                    + Salario normal ({formatMoney(preview.dobleSueldo.salarioNormal)}) = <strong>{formatMoney(preview.dobleSueldo.totalConSalarioNormal)}</strong> en ese cobro
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Bonificación Anual */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: "1px dashed var(--line)", paddingTop: 8 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 600, color: "var(--ink)", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={Boolean(fObj.aplicaBonificacion)}
              onChange={(e) => updateField({ aplicaBonificacion: e.target.checked })}
            />
            Calcular Bonificación Anual
          </label>
          {fObj.aplicaBonificacion && (
            <>
              <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.1fr 0.7fr 0.8fr 1.2fr", gap: 6 }}>
                <select
                  value={fObj.mesBonificacion}
                  onChange={(e) => {
                    if (onBonifTouch) onBonifTouch();
                    updateField({ mesBonificacion: e.target.value });
                  }}
                  style={{ padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12, background: "var(--card)" }}
                >
                  {MESES_NOMBRES_INGRESO.map((mName, idx) => (
                    <option key={mName} value={String(idx + 1)}>{mName}</option>
                  ))}
                </select>
                <input
                  className="despensa-mono"
                  type="number"
                  min="1"
                  max="31"
                  placeholder="Día (30)"
                  value={fObj.diaBonificacion}
                  onChange={(e) => {
                    if (onBonifTouch) onBonifTouch();
                    updateField({ diaBonificacion: e.target.value });
                  }}
                  style={{ padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12 }}
                />
                <input
                  className="despensa-mono"
                  type="number"
                  min="1"
                  max="120"
                  placeholder="Días (45)"
                  title="Días de salario para el cálculo de bonificación (Art. 223: 45 a 60 días)"
                  value={fObj.diasBonificacion}
                  onChange={(e) => updateField({ diasBonificacion: e.target.value })}
                  style={{ padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12 }}
                />
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Monto fijo opcional"
                  value={fObj.montoBonificacion}
                  onChange={(e) => updateField({ montoBonificacion: e.target.value })}
                  style={{ padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12 }}
                />
              </div>
              {preview.bonificacion && (
                <div style={{ fontSize: 11, color: "var(--amber)", background: "rgba(245, 158, 11, 0.08)", borderRadius: 6, padding: "6px 8px", lineHeight: 1.45 }}>
                  <div>
                    <strong>Bonificación ({preview.bonificacion.fechaEtiqueta}):</strong> {formatMoney(preview.bonificacion.monto)} ({preview.bonificacion.diasBonificacion} días)
                  </div>
                  <div>
                    + Salario normal ({formatMoney(preview.bonificacion.salarioNormal)}) = <strong>{formatMoney(preview.bonificacion.totalConSalarioNormal)}</strong> en ese cobro
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  const renderEditForm = () => (
    <div>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
        <input
          placeholder="Nombre de la fuente"
          value={editForm.nombre}
          onChange={(e) => setEditForm({ ...editForm, nombre: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <select
          value={editForm.tipo}
          onChange={(e) => setEditForm({ ...editForm, tipo: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          {FUENTE_TIPOS.map((t) => (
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
          className="despensa-mono"
          type="number"
          step="0.01"
          placeholder="Monto por pago"
          value={editForm.montoEsperado}
          onChange={(e) => setEditForm({ ...editForm, montoEsperado: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <select
          value={editForm.frecuencia}
          onChange={(e) => setEditForm({ ...editForm, frecuencia: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          {FRECUENCIAS_INGRESO.map((fr) => (
            <option key={fr} value={fr}>{fr}</option>
          ))}
        </select>
        <input
          placeholder="Día(s) de pago"
          value={editForm.diaPago}
          onChange={(e) => setEditForm({ ...editForm, diaPago: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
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
      <div style={{ marginBottom: 8 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--ink-soft)", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={editForm.aplicaDeduccionesLey}
            onChange={(e) => setEditForm({ ...editForm, aplicaDeduccionesLey: e.target.checked })}
          />
          Este ingreso tiene deducciones de ley (AFP, SFS, ISR) — el monto de arriba es bruto
        </label>
        {editForm.aplicaDeduccionesLey &&
          (() => {
            const monto = parseFloat(editForm.montoEsperado);
            if (!Number.isFinite(monto) || monto <= 0) return null;
            const factor = { Semanal: 52 / 12, Quincenal: 2, Mensual: 1, Anual: 1 / 12, Único: 0 }[editForm.frecuencia] ?? 1;
            const bruto = monto * factor;
            const { afp, sfs, isr, neto } = calcularDeduccionesLey(bruto);
            const netoPorPago = factor > 0 ? neto / factor : neto;
            return (
              <div style={{ fontSize: 11, color: "var(--sage)", marginTop: 6, lineHeight: 1.5 }}>
                AFP: {formatMoney(afp / (factor || 1))} · SFS: {formatMoney(sfs / (factor || 1))} · ISR: {formatMoney(isr / (factor || 1))}
                <br />
                Neto estimado por pago: <strong>{formatMoney(netoPorPago)}</strong>
              </div>
            );
          })()}
      </div>

      {renderBeneficiosConfigSection(editForm, (patch) => setEditForm((prev) => ({ ...prev, ...patch })))}

      <input
        placeholder="Código de empleado (opcional)"
        value={editForm.codigoEmpleado}
        onChange={(e) => setEditForm({ ...editForm, codigoEmpleado: e.target.value })}
        style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 8 }}
      />
      <input
        className="despensa-mono"
        type="number"
        min="0"
        placeholder="Días de vacaciones al año (opcional)"
        value={editForm.diasVacacionesAnuales}
        onChange={(e) => setEditForm({ ...editForm, diasVacacionesAnuales: e.target.value })}
        style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 8 }}
      />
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

  const renderPuntualesPanel = (f) => {
    const resFuente = resumenPorFuente[f.id];
    const tieneProyeccion = resFuente && (resFuente.dobleSueldo || resFuente.bonificacion);
    return (
      <div>
        {tieneProyeccion && (
          <div style={{ marginBottom: 10, padding: "8px 10px", background: "var(--card)", border: "1px solid var(--line-soft)", borderRadius: 8 }}>
            <div className="despensa-tab-font" style={{ fontSize: 10.5, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 6 }}>
              Cálculo automático programado ({currentYear})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {resFuente.dobleSueldo && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6, fontSize: 12 }}>
                  <div>
                    <strong style={{ color: "var(--sage)" }}>Doble Sueldo (Regalía Pascual)</strong>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                      {resFuente.dobleSueldo.fechaEtiqueta} ({formatearQuincenaLegible(resFuente.dobleSueldo.quincena)}) · Sin ITBIS ni retenciones · + Salario normal ({formatMoney(resFuente.dobleSueldo.salarioNormal)}) = <strong style={{ color: "var(--ink)" }}>{formatMoney(resFuente.dobleSueldo.totalConSalarioNormal)}</strong>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="despensa-mono" style={{ fontWeight: 700, color: "var(--sage)" }}>
                      {formatMoney(resFuente.dobleSueldo.monto)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        abrirAgregarPuntual(f.id, {
                          tipo: "Regalía Pascual",
                          monto: resFuente.dobleSueldo.monto,
                          fecha: resFuente.dobleSueldo.fecha,
                          notas: "Doble sueldo sin ITBIS ni retenciones",
                        })
                      }
                      style={{ fontSize: 11, padding: "2px 8px", borderRadius: 6, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", cursor: "pointer" }}
                    >
                      Fijar monto
                    </button>
                  </div>
                </div>
              )}
              {resFuente.bonificacion && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6, fontSize: 12, borderTop: resFuente.dobleSueldo ? "1px dashed var(--line-soft)" : "none", paddingTop: resFuente.dobleSueldo ? 6 : 0 }}>
                  <div>
                    <strong style={{ color: "var(--amber)" }}>Bonificación Anual ({resFuente.bonificacion.diasBonificacion} días)</strong>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                      {resFuente.bonificacion.fechaEtiqueta} ({formatearQuincenaLegible(resFuente.bonificacion.quincena)}) · + Salario normal ({formatMoney(resFuente.bonificacion.salarioNormal)}) = <strong style={{ color: "var(--ink)" }}>{formatMoney(resFuente.bonificacion.totalConSalarioNormal)}</strong>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="despensa-mono" style={{ fontWeight: 700, color: "var(--amber)" }}>
                      {formatMoney(resFuente.bonificacion.monto)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        abrirAgregarPuntual(f.id, {
                          tipo: "Bonificación",
                          monto: resFuente.bonificacion.monto,
                          fecha: resFuente.bonificacion.fecha,
                          notas: `Bonificación anual (${resFuente.bonificacion.diasBonificacion} días)`,
                        })
                      }
                      style={{ fontSize: 11, padding: "2px 8px", borderRadius: 6, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", cursor: "pointer" }}
                    >
                      Fijar monto
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <span className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", display: "flex", alignItems: "center", gap: 4 }}>
            <Gift size={11} /> Ingresos puntuales registrados
          </span>
          <button
            onClick={() => (agregandoPuntualId === f.id ? setAgregandoPuntualId(null) : abrirAgregarPuntual(f.id))}
            style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 11, color: "var(--sage)", background: "transparent", border: "none", cursor: "pointer", padding: 0 }}
          >
            {agregandoPuntualId === f.id ? <X size={11} /> : <Plus size={11} />}
            {agregandoPuntualId === f.id ? "Cancelar" : "Agregar"}
          </button>
        </div>

        {agregandoPuntualId === f.id && (
          <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: 10, marginBottom: 8 }}>
            <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 6, marginBottom: 6 }}>
              <select
                value={puntualTipo}
                onChange={(e) => setPuntualTipo(e.target.value)}
                style={{ padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12, background: "var(--card)" }}
              >
                {TIPOS_INGRESO_PUNTUAL.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="Monto"
                value={puntualMonto}
                onChange={(e) => setPuntualMonto(e.target.value)}
                style={{ padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12 }}
              />
            </div>
            <input
              type="date"
              value={puntualFecha}
              onChange={(e) => setPuntualFecha(e.target.value)}
              style={{ width: "100%", padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12, marginBottom: 6 }}
            />
            <input
              placeholder="Notas (opcional)"
              value={puntualNotas}
              onChange={(e) => setPuntualNotas(e.target.value)}
              style={{ width: "100%", padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12, marginBottom: 8 }}
            />
            <button
              onClick={() => guardarPuntual(f)}
              disabled={puntualSaving}
              style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 12px", fontSize: 12, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 7, cursor: puntualSaving ? "not-allowed" : "pointer" }}
            >
              <Check size={12} /> {puntualSaving ? "Guardando…" : "Guardar"}
            </button>
            {puntualError && <div style={{ marginTop: 6, fontSize: 11, color: "var(--stamp)" }}>{puntualError}</div>}
          </div>
        )}

        {(puntualesPorFuente[f.id] || []).length === 0 ? (
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>Sin ingresos puntuales registrados manualmente.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {puntualesPorFuente[f.id].map((ip) => (
              <div
                key={ip.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "6px 8px",
                  background: "var(--card)",
                  border: "1px solid var(--line-soft)",
                  borderRadius: 7,
                  opacity: ip.recibido ? 0.7 : 1,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 500 }}>
                    {ip.tipo}
                    {ip.recibido && (
                      <span className="despensa-mono" style={{ marginLeft: 5, fontSize: 9, fontWeight: 600, padding: "1px 5px", borderRadius: 8, background: "var(--sage-bg)", color: "var(--sage)" }}>
                        Recibido
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>{formatDateDisplay(ip.fecha)}{ip.notas && ` · ${ip.notas}`}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  <span className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 600, color: ip.recibido ? "var(--sage)" : "var(--ink)" }}>
                    {formatMoney(ip.monto)}
                  </span>
                  {!ip.recibido && (
                    <>
                      <button
                        onClick={() => recibirPuntual(ip)}
                        disabled={recibiendoId === ip.id}
                        title="Marcar como recibido y registrar el ingreso"
                        style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, background: "transparent", color: "var(--sage)", border: "none", borderRadius: 5, cursor: "pointer" }}
                      >
                        <Check size={13} />
                      </button>
                      <button
                        onClick={async () => {
                          if (await confirm(`¿Eliminar este ingreso puntual (${ip.tipo})?`)) deleteIngresoPuntual(ip.id);
                        }}
                        title="Eliminar"
                        style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, background: "transparent", color: "var(--stamp)", border: "none", borderRadius: 5, cursor: "pointer" }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div>
      {fuentes.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))", gap: 10, marginBottom: 16 }}>
          <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Ingreso mensual neto (activas)</div>
            <div className="despensa-mono" style={{ fontSize: 16, fontWeight: 700, color: "var(--sage)", marginTop: 2 }}>
              {formatMoney(resumenAnual.regularNetoMensual)}
            </div>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 2 }}>
              {formatMoney(resumenAnual.regularNetoQuincenal)} / quincena regular
            </div>
          </div>

          {resumenAnual.regaliaPascual.monto > 0 && (
            <div style={{ background: "var(--card)", border: "1px solid rgba(16, 185, 129, 0.35)", borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 11, color: "var(--sage)", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                <Gift size={12} /> Doble Sueldo · {resumenAnual.regaliaPascual.fechaEtiqueta}
              </div>
              <div className="despensa-mono" style={{ fontSize: 16, fontWeight: 700, color: "var(--sage)", marginTop: 2 }}>
                {formatMoney(resumenAnual.regaliaPascual.monto)}
              </div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 2 }}>
                Sin ITBIS/impuestos · + salario normal: <strong style={{ color: "var(--ink)" }}>{formatMoney(resumenAnual.regaliaPascual.totalCobroEnQuincena)}</strong>
              </div>
            </div>
          )}

          {resumenAnual.bonificacion.monto > 0 && (
            <div style={{ background: "var(--card)", border: "1px solid rgba(245, 158, 11, 0.35)", borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 11, color: "var(--amber)", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                <Award size={12} /> Bonificación · {resumenAnual.bonificacion.fechaEtiqueta}
              </div>
              <div className="despensa-mono" style={{ fontSize: 16, fontWeight: 700, color: "var(--amber)", marginTop: 2 }}>
                {formatMoney(resumenAnual.bonificacion.monto)}
              </div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 2 }}>
                + salario normal: <strong style={{ color: "var(--ink)" }}>{formatMoney(resumenAnual.bonificacion.totalCobroEnQuincena)}</strong>
              </div>
            </div>
          )}

          <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Total anual proyectado ({currentYear})</div>
            <div className="despensa-mono" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", marginTop: 2 }}>
              {formatMoney(resumenAnual.totalIngresoAnual)}
            </div>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 2 }}>
              12 meses + Doble sueldo + Bonificación
            </div>
          </div>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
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
          {showForm ? "Cancelar" : "Agregar fuente de ingreso"}
        </button>
        <CrudViewToggle mode={vistaModo} onChange={cambiarVistaModo} />
      </div>

      {showForm && (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 8, marginBottom: 8 }}>
            <input
              autoFocus
              placeholder="Nombre, ej. Bellon S.A.S"
              value={form.nombre}
              onChange={(e) => handleAddNombreChange(e.target.value)}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <select
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              {FUENTE_TIPOS.map((t) => (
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
            <select
              value={form.frecuencia}
              onChange={(e) => setForm({ ...form, frecuencia: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              {FRECUENCIAS_INGRESO.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              placeholder="Monto por pago"
              value={form.montoEsperado}
              onChange={(e) => setForm({ ...form, montoEsperado: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              placeholder="Día(s) de pago, ej. 15 y 30"
              value={form.diaPago}
              onChange={(e) => setForm({ ...form, diaPago: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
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

          <div style={{ marginBottom: 8 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--ink-soft)", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={form.aplicaDeduccionesLey}
                onChange={(e) => setForm({ ...form, aplicaDeduccionesLey: e.target.checked })}
              />
              Este ingreso tiene deducciones de ley (AFP, SFS, ISR) — el monto de arriba es bruto
            </label>
            {form.aplicaDeduccionesLey &&
              (() => {
                const monto = parseFloat(form.montoEsperado);
                if (!Number.isFinite(monto) || monto <= 0) return null;
                const factor = { Semanal: 52 / 12, Quincenal: 2, Mensual: 1, Anual: 1 / 12, Único: 0 }[form.frecuencia] ?? 1;
                const bruto = monto * factor;
                const { afp, sfs, isr, neto } = calcularDeduccionesLey(bruto);
                const netoPorPago = factor > 0 ? neto / factor : neto;
                return (
                  <div style={{ fontSize: 11, color: "var(--sage)", marginTop: 6, lineHeight: 1.5 }}>
                    AFP: {formatMoney(afp / (factor || 1))} · SFS: {formatMoney(sfs / (factor || 1))} · ISR: {formatMoney(isr / (factor || 1))}
                    <br />
                    Neto estimado por pago: <strong>{formatMoney(netoPorPago)}</strong>
                  </div>
                );
              })()}
          </div>

          {renderBeneficiosConfigSection(
            form,
            (patch) => setForm((prev) => ({ ...prev, ...patch })),
            () => setBonifFechaManual(true)
          )}

          <input
            placeholder="Código de empleado (opcional)"
            value={form.codigoEmpleado}
            onChange={(e) => setForm({ ...form, codigoEmpleado: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 8 }}
          />

          <input
            className="despensa-mono"
            type="number"
            min="0"
            placeholder="Días de vacaciones al año (opcional)"
            value={form.diasVacacionesAnuales}
            onChange={(e) => setForm({ ...form, diasVacacionesAnuales: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 8 }}
          />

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
            {saving ? "Guardando…" : "Guardar fuente de ingreso"}
          </button>
          {formError && (
            <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>{formError}</div>
          )}
        </div>
      )}

      {fuentes.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          Todavía no registraste ninguna fuente de ingreso.
        </div>
      ) : !isMobile && vistaModo === "tabla" ? (
        <CrudTable
          rows={fuentes}
          columns={[
            {
              key: "no",
              label: "No.",
              mono: true,
              render: (_f, idx) => <span style={{ color: "var(--ink-soft)", fontWeight: 600 }}>{idx + 1}</span>,
            },
            {
              key: "nombre",
              label: "Fuente / Entidad",
              wrap: true,
              render: (f) => (
                <div>
                  <div style={{ fontWeight: 600, color: "var(--ink)" }}>{f.nombre}</div>
                  {f.entidadName && <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>{f.entidadName}</div>}
                </div>
              ),
            },
            {
              key: "tipo",
              label: "Tipo",
              render: (f) => f.tipo,
            },
            {
              key: "monto",
              label: "Monto por pago",
              align: "right",
              mono: true,
              render: (f) => {
                const res = resumenPorFuente[f.id];
                return (
                  <div>
                    <span style={{ fontWeight: 600, color: "var(--sage)" }}>
                      {f.montoEsperado != null ? formatMoney(f.montoEsperado) : "—"}
                    </span>
                    {f.aplicaDeduccionesLey && res && res.netoPorPago > 0 && (
                      <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                        Neto: {formatMoney(res.netoPorPago)}
                      </div>
                    )}
                  </div>
                );
              },
            },
            {
              key: "frecuencia",
              label: "Frecuencia / Día",
              render: (f) => (
                <div>
                  <div>{f.frecuencia || "—"}</div>
                  {f.diaPago && <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Día(s) {f.diaPago}</div>}
                </div>
              ),
            },
            {
              key: "beneficios",
              label: "Doble sueldo / Bonific.",
              wrap: true,
              render: (f) => {
                const res = resumenPorFuente[f.id];
                if (!res || (!res.dobleSueldo && !res.bonificacion)) return <span style={{ color: "var(--ink-soft)" }}>—</span>;
                return (
                  <div style={{ fontSize: 11, lineHeight: 1.4 }}>
                    {res.dobleSueldo && (
                      <div style={{ color: "var(--sage)" }}>
                        <strong>Doble ({res.dobleSueldo.fechaEtiqueta}):</strong> {formatMoney(res.dobleSueldo.monto)}
                        <div style={{ fontSize: 10, color: "var(--ink-soft)" }}>
                          Sin ITBIS · + sueldo: {formatMoney(res.dobleSueldo.totalConSalarioNormal)}
                        </div>
                      </div>
                    )}
                    {res.bonificacion && (
                      <div style={{ color: "var(--amber)", marginTop: res.dobleSueldo ? 3 : 0 }}>
                        <strong>Bonif. ({res.bonificacion.fechaEtiqueta}):</strong> {formatMoney(res.bonificacion.monto)}
                      </div>
                    )}
                  </div>
                );
              },
            },
            {
              key: "recibido",
              label: "Recibido",
              align: "right",
              mono: true,
              render: (f) => (recibidoPorFuente[f.id] > 0 ? formatMoney(recibidoPorFuente[f.id]) : "—"),
            },
            {
              key: "estado",
              label: "Estado",
              align: "center",
              render: (f) => <EstadoBadge estado={f.estado} onChange={(estado) => updateFuenteIngresoEstado(f.id, estado)} />,
            },
          ]}
          extraActions={(f) => {
            const cant = (puntualesPorFuente[f.id] || []).length;
            const abierto = bonosAbiertoId === f.id;
            return (
              <button
                type="button"
                onClick={() => setBonosAbiertoId((prev) => (prev === f.id ? null : f.id))}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "5px 9px",
                  fontSize: 12,
                  fontWeight: 500,
                  borderRadius: 6,
                  border: "1px solid var(--line)",
                  background: abierto ? "var(--sage-bg)" : "var(--card)",
                  color: abierto ? "var(--sage)" : "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                <Gift size={12} /> Bonos{cant > 0 ? ` (${cant})` : ""}
              </button>
            );
          }}
          onEdit={(f) => startEdit(f)}
          onDelete={async (f) => {
            if (await confirm("¿Eliminar esta fuente de ingreso?")) deleteFuenteIngreso(f.id);
          }}
          isRowExpanded={(f) => editingId === f.id || bonosAbiertoId === f.id}
          renderExpandedRow={(f) => (editingId === f.id ? renderEditForm() : renderPuntualesPanel(f))}
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {fuentes.map((f) => {
            const res = resumenPorFuente[f.id];
            return (
              <div key={f.id} data-record-id={f.id} style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "12px 14px" }}>
                {editingId === f.id ? (
                  renderEditForm()
                ) : (
                  <>
                    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <Briefcase size={14} style={{ color: "var(--ink-soft)" }} />
                          <span style={{ fontSize: 14, fontWeight: 500 }}>{f.nombre}</span>
                          <EstadoBadge estado={f.estado} onChange={(estado) => updateFuenteIngresoEstado(f.id, estado)} />
                        </div>
                        <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 3, display: "flex", alignItems: "center", gap: 5 }}>
                          {f.tipo}
                          {f.entidadName && (
                            <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                              · <Landmark size={11} /> {f.entidadName}
                            </span>
                          )}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 2, flexShrink: 0 }}>
                        <button
                          onClick={() => startEdit(f)}
                          title="Editar fuente de ingreso"
                          style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", color: "var(--ink-soft)", border: "none", borderRadius: 6, cursor: "pointer" }}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={async () => {
                            if (await confirm("¿Eliminar esta fuente de ingreso?")) deleteFuenteIngreso(f.id);
                          }}
                          title="Eliminar fuente de ingreso"
                          style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", color: "var(--stamp)", border: "none", borderRadius: 6, cursor: "pointer" }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(100px, 1fr))", gap: 10 }}>
                      <Field label="Monto por pago" value={f.montoEsperado != null ? formatMoney(f.montoEsperado) : "—"} />
                      <Field label="Frecuencia" value={f.frecuencia || "—"} />
                      <Field label="Día(s) de pago" value={f.diaPago || "—"} />
                      {f.codigoEmpleado && <Field label="Código de empleado" value={f.codigoEmpleado} />}
                    </div>

                    {res && (res.dobleSueldo || res.bonificacion) && (
                      <div style={{ marginTop: 10, padding: "8px 10px", background: "var(--paper)", borderRadius: 8, border: "1px solid var(--line-soft)", display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5 }}>
                        {res.dobleSueldo && (
                          <div style={{ color: "var(--sage)" }}>
                            <strong>Doble Sueldo ({res.dobleSueldo.fechaEtiqueta}):</strong> {formatMoney(res.dobleSueldo.monto)} · Sin ITBIS/impuestos · Total con salario normal: <strong>{formatMoney(res.dobleSueldo.totalConSalarioNormal)}</strong>
                          </div>
                        )}
                        {res.bonificacion && (
                          <div style={{ color: "var(--amber)" }}>
                            <strong>Bonificación ({res.bonificacion.fechaEtiqueta}):</strong> {formatMoney(res.bonificacion.monto)} · Total con salario normal: <strong>{formatMoney(res.bonificacion.totalConSalarioNormal)}</strong>
                          </div>
                        )}
                      </div>
                    )}

                    {recibidoPorFuente[f.id] > 0 && (
                      <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
                        <Field label="Total recibido (histórico)" value={<span style={{ color: "var(--sage)" }}>{formatMoney(recibidoPorFuente[f.id])}</span>} />
                      </div>
                    )}

                    {f.notas && (
                      <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 8, borderTop: "1px solid var(--line-soft)", paddingTop: 8 }}>
                        {f.notas}
                      </div>
                    )}

                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
                      {renderPuntualesPanel(f)}
                    </div>
                  </>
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
      <div className="despensa-mono" style={{ fontSize: 13, marginTop: 2 }}>{value}</div>
    </div>
  );
}

function EstadoBadge({ estado, onChange }) {
  const colors = {
    Activo: { bg: "var(--sage-bg)", color: "var(--sage)" },
    Inactivo: { bg: "var(--line-soft)", color: "var(--ink-soft)" },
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
