import React, { useMemo, useState } from "react";
import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Gift,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import {
  addProgramaLealtad,
  ajustarSaldoProgramaLealtad,
  deleteProgramaLealtad,
  sincronizarLealtadDesdeMovimientos,
  updateProgramaLealtad,
} from "../lib/db";
import { confirm } from "../lib/confirm";
import {
  PLANTILLAS_LEALTAD,
  UNIDADES_LEALTAD,
  calcularPuntosLealtad,
  construirResumenLealtad,
  describirReglaLealtad,
  formatearSaldoLealtad,
  normalizarTextoLealtad,
} from "../lib/programasLealtad";
import MiniTarjetaLogoBadge from "./MiniTarjetaLogoBadge.jsx";
import Switch from "./Switch.jsx";

function formatMoneyRD(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "RD$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function emptyForm() {
  return {
    nombre: "",
    unidad: "puntos",
    entidadId: "",
    tipoInstrumento: "tarjeta",
    tarjetaId: "",
    membresiaId: "",
    esGratis: false,
    activo: true,
    monedaRegla: "DOP",
    montoPorUnidad: "100",
    unidadesPorMonto: "1",
    valorPorUnidad: "1",
    aplicarEn: "consumo",
    redondeo: "floor",
    saldoInicial: "0",
    notas: "",
  };
}

function toEditForm(p) {
  return {
    nombre: p.nombre || "",
    unidad: p.unidad || "puntos",
    entidadId: p.entidadId || "",
    tipoInstrumento: p.tipoInstrumento || "tarjeta",
    tarjetaId: p.tarjetaId || "",
    membresiaId: p.membresiaId || "",
    esGratis: Boolean(p.esGratis),
    activo: p.activo !== false,
    monedaRegla: p.monedaRegla || "DOP",
    montoPorUnidad: p.montoPorUnidad != null ? String(p.montoPorUnidad) : "100",
    unidadesPorMonto: p.unidadesPorMonto != null ? String(p.unidadesPorMonto) : "1",
    valorPorUnidad: p.valorPorUnidad != null ? String(p.valorPorUnidad) : "0",
    aplicarEn: p.aplicarEn || "consumo",
    redondeo: p.redondeo || "floor",
    saldoInicial: p.saldo != null ? String(p.saldo) : "0",
    notas: p.notas || "",
  };
}

export default function ProgramasLealtad({
  programasLealtad = [],
  entidades = [],
  tarjetas = [],
  membresias = [],
  tipoCambio = null,
}) {
  const tasaUSD =
    tipoCambio?.rates?.USD ??
    (typeof tipoCambio === "number" ? tipoCambio : null) ??
    60;

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState(null);

  const [ajusteOpenId, setAjusteOpenId] = useState(null);
  const [ajusteTipo, setAjusteTipo] = useState("canje"); // "canje" | "ajuste"
  const [ajustePuntos, setAjustePuntos] = useState("");
  const [ajusteNota, setAjusteNota] = useState("");
  const [ajusteSaving, setAjusteSaving] = useState(false);

  const [historialOpenId, setHistorialOpenId] = useState(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [syncMensaje, setSyncMensaje] = useState(null);

  const handleSincronizarMovimientos = async () => {
    setSincronizando(true);
    setSyncMensaje(null);
    try {
      const res = await sincronizarLealtadDesdeMovimientos();
      if (res.movimientosAcreditados > 0) {
        setSyncMensaje(
          `Se acreditaron ${res.puntosTotales} puntos/millas de ${res.movimientosAcreditados} ${res.movimientosAcreditados === 1 ? "movimiento" : "movimientos"} pendientes.`
        );
      } else {
        setSyncMensaje("Todos tus movimientos con tarjeta y comercios ya estaban sincronizados.");
      }
    } catch (err) {
      setSyncMensaje(err?.message || "No se pudo sincronizar los movimientos.");
    } finally {
      setSincronizando(false);
    }
  };

  const programasEnriquecidos = useMemo(
    () =>
      construirResumenLealtad({
        programasLealtad,
        entidades,
        tarjetas,
        membresias,
      }),
    [programasLealtad, entidades, tarjetas, membresias]
  );

  const programasPropios = useMemo(
    () => programasEnriquecidos.filter((p) => !p.esLegacyAfiliado),
    [programasEnriquecidos]
  );

  const programasLegacy = useMemo(
    () => programasEnriquecidos.filter((p) => p.esLegacyAfiliado),
    [programasEnriquecidos]
  );

  const totalValorRD = useMemo(
    () => programasEnriquecidos.reduce((s, p) => s + (Number(p.equivalenciaRD) || 0), 0),
    [programasEnriquecidos]
  );

  const aplicarPlantilla = (plantilla) => {
    const hint = normalizarTextoLealtad(plantilla.entidadHint);
    const entidadMatch = (entidades || []).find((e) =>
      normalizarTextoLealtad(e.name).includes(hint)
    );
    const tarjetaMatch =
      plantilla.tipoInstrumento === "tarjeta"
        ? (tarjetas || []).find(
            (t) =>
              t.estado === "Activa" &&
              ((entidadMatch && t.entidadId === entidadMatch.docId) ||
                normalizarTextoLealtad(`${t.nombre} ${t.entidadName}`).includes(hint))
          )
        : null;
    const membresiaMatch =
      plantilla.tipoInstrumento === "membresia"
        ? (membresias || []).find(
            (m) =>
              m.estado === "Activa" &&
              ((entidadMatch && m.entidadId === entidadMatch.docId) ||
                normalizarTextoLealtad(`${m.nombre} ${m.entidadName}`).includes(hint) ||
                normalizarTextoLealtad(m.nombre).includes("bravisim"))
          )
        : null;

    setForm({
      nombre: plantilla.nombre,
      unidad: plantilla.unidad,
      entidadId: entidadMatch?.docId || tarjetaMatch?.entidadId || "",
      tipoInstrumento: plantilla.tipoInstrumento,
      tarjetaId: tarjetaMatch?.id || "",
      membresiaId: membresiaMatch?.id || "",
      esGratis: Boolean(plantilla.esGratis),
      activo: true,
      monedaRegla: plantilla.monedaRegla,
      montoPorUnidad: String(plantilla.montoPorUnidad),
      unidadesPorMonto: String(plantilla.unidadesPorMonto),
      valorPorUnidad: String(plantilla.valorPorUnidad),
      aplicarEn: plantilla.aplicarEn,
      redondeo: plantilla.redondeo,
      saldoInicial:
        entidadMatch?.tarjetaAfiliado?.puntos?.saldo > 0 && plantilla.id === "bravisimo"
          ? String(entidadMatch.tarjetaAfiliado.puntos.saldo)
          : "0",
      notas: plantilla.notas,
    });
    setFormError(null);
    setShowForm(true);
  };

  const handleCreate = async () => {
    const nombre = form.nombre.trim();
    if (!nombre) {
      setFormError("Ingresa un nombre para el programa (ej. Millas Popular o Club Bravísimo).");
      return;
    }
    if (form.tipoInstrumento === "tarjeta" && !form.tarjetaId) {
      setFormError("Selecciona la tarjeta asociada a este programa.");
      return;
    }
    if (form.tipoInstrumento !== "tarjeta" && !form.entidadId && !form.membresiaId) {
      setFormError("Selecciona la entidad o membresía asociada.");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const tarjeta = (tarjetas || []).find((t) => t.id === form.tarjetaId) || null;
      const membresia = (membresias || []).find((m) => m.id === form.membresiaId) || null;
      const entidadIdFinal = form.entidadId || tarjeta?.entidadId || membresia?.entidadId || null;
      const entidad = (entidades || []).find((e) => e.docId === entidadIdFinal) || null;

      await addProgramaLealtad({
        nombre,
        unidad: form.unidad,
        entidadId: entidadIdFinal,
        entidadName: entidad?.name || tarjeta?.entidadName || membresia?.entidadName || "",
        entidadLogoUrl: entidad?.logoUrl || tarjeta?.entidadLogoUrl || "",
        tipoInstrumento: form.tipoInstrumento,
        tarjetaId: form.tipoInstrumento === "tarjeta" ? form.tarjetaId || null : null,
        tarjetaNombre: form.tipoInstrumento === "tarjeta" ? tarjeta?.nombre || "" : "",
        membresiaId: form.tipoInstrumento === "membresia" ? form.membresiaId || null : null,
        membresiaNombre: form.tipoInstrumento === "membresia" ? membresia?.nombre || "" : "",
        esGratis: Boolean(form.esGratis),
        activo: form.activo !== false,
        monedaRegla: form.monedaRegla,
        montoPorUnidad: parseFloat(form.montoPorUnidad) || 100,
        unidadesPorMonto: parseFloat(form.unidadesPorMonto) || 1,
        valorPorUnidad: parseFloat(form.valorPorUnidad) || 0,
        aplicarEn: form.aplicarEn,
        redondeo: form.redondeo,
        saldoInicial: parseFloat(form.saldoInicial) || 0,
        notas: form.notas,
      });

      setForm(emptyForm());
      setShowForm(false);
    } catch (err) {
      setFormError(err?.message || "No se pudo guardar el programa de lealtad.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async () => {
    const nombre = (editForm?.nombre || "").trim();
    if (!nombre) {
      setEditError("El nombre del programa no puede quedar vacío.");
      return;
    }
    if (editForm.tipoInstrumento === "tarjeta" && !editForm.tarjetaId) {
      setEditError("Selecciona la tarjeta asociada.");
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const tarjeta = (tarjetas || []).find((t) => t.id === editForm.tarjetaId) || null;
      const membresia = (membresias || []).find((m) => m.id === editForm.membresiaId) || null;
      const entidadIdFinal = editForm.entidadId || tarjeta?.entidadId || membresia?.entidadId || null;
      const entidad = (entidades || []).find((e) => e.docId === entidadIdFinal) || null;

      await updateProgramaLealtad(editingId, {
        nombre,
        unidad: editForm.unidad,
        entidadId: entidadIdFinal,
        entidadName: entidad?.name || tarjeta?.entidadName || membresia?.entidadName || "",
        entidadLogoUrl: entidad?.logoUrl || tarjeta?.entidadLogoUrl || "",
        tipoInstrumento: editForm.tipoInstrumento,
        tarjetaId: editForm.tipoInstrumento === "tarjeta" ? editForm.tarjetaId || null : null,
        tarjetaNombre: editForm.tipoInstrumento === "tarjeta" ? tarjeta?.nombre || "" : "",
        membresiaId: editForm.tipoInstrumento === "membresia" ? editForm.membresiaId || null : null,
        membresiaNombre: editForm.tipoInstrumento === "membresia" ? membresia?.nombre || "" : "",
        esGratis: Boolean(editForm.esGratis),
        activo: editForm.activo !== false,
        monedaRegla: editForm.monedaRegla,
        montoPorUnidad: parseFloat(editForm.montoPorUnidad) || 100,
        unidadesPorMonto: parseFloat(editForm.unidadesPorMonto) || 1,
        valorPorUnidad: parseFloat(editForm.valorPorUnidad) || 0,
        aplicarEn: editForm.aplicarEn,
        redondeo: editForm.redondeo,
        notas: (editForm.notas || "").trim(),
      });
      setEditingId(null);
      setEditForm(null);
    } catch (err) {
      setEditError(err?.message || "No se pudo actualizar el programa.");
    } finally {
      setEditSaving(false);
    }
  };

  const handleConfirmAjuste = async (prog) => {
    const val = parseFloat(ajustePuntos);
    if (!Number.isFinite(val) || val === 0) return;
    setAjusteSaving(true);
    try {
      await ajustarSaldoProgramaLealtad(prog.id, {
        tipo: ajusteTipo,
        puntos: val,
        descripcion: ajusteNota,
      });
      setAjusteOpenId(null);
      setAjustePuntos("");
      setAjusteNota("");
    } finally {
      setAjusteSaving(false);
    }
  };

  const renderPlanFields = (state, setState, isEdit = false) => {
    const tarjetasFiltradas =
      state.entidadId
        ? (tarjetas || []).filter((t) => !t.entidadId || t.entidadId === state.entidadId)
        : tarjetas || [];
    const tarjetasMostrar = tarjetasFiltradas.length > 0 ? tarjetasFiltradas : tarjetas || [];

    const membresiasFiltradas =
      state.entidadId
        ? (membresias || []).filter((m) => !m.entidadId || m.entidadId === state.entidadId)
        : membresias || [];
    const membresiasMostrar = membresiasFiltradas.length > 0 ? membresiasFiltradas : membresias || [];

    const simMonto = 3000;
    const simPuntos = calcularPuntosLealtad(
      simMonto,
      "RDS",
      {
        activo: true,
        monedaRegla: state.monedaRegla,
        montoPorUnidad: parseFloat(state.montoPorUnidad) || 100,
        unidadesPorMonto: parseFloat(state.unidadesPorMonto) || 1,
        redondeo: state.redondeo,
      },
      tasaUSD
    );
    const simEqRD =
      (parseFloat(state.valorPorUnidad) || 0) > 0
        ? Math.round(simPuntos * (parseFloat(state.valorPorUnidad) || 0) * 100) / 100
        : 0;

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
              Nombre del programa
            </div>
            <input
              placeholder="Ej. Millas Popular, Club Bravísimo"
              value={state.nombre}
              onChange={(e) => setState({ ...state, nombre: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
              Unidad
            </div>
            <select
              value={state.unidad}
              onChange={(e) => setState({ ...state, unidad: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              {UNIDADES_LEALTAD.map((u) => (
                <option key={u.id} value={u.id}>{u.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
              Entidad asociada
            </div>
            <select
              value={state.entidadId}
              onChange={(e) => {
                const nextEntId = e.target.value;
                const autoCard =
                  state.tipoInstrumento === "tarjeta"
                    ? (tarjetas || []).find((t) => t.estado === "Activa" && t.entidadId === nextEntId)
                    : null;
                setState({
                  ...state,
                  entidadId: nextEntId,
                  tarjetaId: autoCard ? autoCard.id : state.tarjetaId,
                });
              }}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              <option value="">Selecciona entidad (Banco Popular, Bravo…)</option>
              {(entidades || []).map((e) => (
                <option key={e.docId} value={e.docId}>{e.name}</option>
              ))}
            </select>
          </div>

          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
              Se activa con
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
              {[
                { id: "tarjeta", label: "Tarjeta" },
                { id: "membresia", label: "Membresía" },
                { id: "entidad", label: "Comercio" },
              ].map((op) => {
                const active = state.tipoInstrumento === op.id;
                return (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => setState({ ...state, tipoInstrumento: op.id })}
                    style={{
                      padding: "7px 6px",
                      borderRadius: 7,
                      fontSize: 11.5,
                      fontWeight: active ? 700 : 500,
                      border: active ? "1.5px solid var(--ink)" : "1px solid var(--line)",
                      background: active ? "var(--ink)" : "var(--card)",
                      color: active ? "var(--card)" : "var(--ink-soft)",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {op.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {state.tipoInstrumento === "tarjeta" && (
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 8 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
                Plástico / Tarjeta vinculada
              </div>
              <select
                value={state.tarjetaId}
                onChange={(e) => {
                  const id = e.target.value;
                  const card = (tarjetas || []).find((t) => t.id === id);
                  setState({
                    ...state,
                    tarjetaId: id,
                    entidadId: card?.entidadId || state.entidadId,
                  });
                }}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
              >
                <option value="">Selecciona tarjeta…</option>
                {tarjetasMostrar.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}{t.ultimos4 ? ` •••• ${t.ultimos4}` : ""}{t.entidadName ? ` · ${t.entidadName}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
                Cuándo genera puntos
              </div>
              <select
                value={state.aplicarEn}
                onChange={(e) => setState({ ...state, aplicarEn: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
              >
                <option value="consumo">Al pagar/consumir con la tarjeta</option>
                <option value="pago">Al pagar el estado de la tarjeta</option>
                <option value="ambos">En consumos y pagos</option>
              </select>
            </div>
          </div>
        )}

        {state.tipoInstrumento === "membresia" && (
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 8, alignItems: "end" }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
                Membresía registrada (opcional)
              </div>
              <select
                value={state.membresiaId}
                onChange={(e) => {
                  const id = e.target.value;
                  const mem = (membresias || []).find((m) => m.id === id);
                  setState({
                    ...state,
                    membresiaId: id,
                    entidadId: mem?.entidadId || state.entidadId,
                  });
                }}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
              >
                <option value="">Sin vincular (se activa por compras en la entidad)</option>
                {membresiasMostrar.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre}{m.entidadName ? ` · ${m.entidadName}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 10px",
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                fontSize: 12.5,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(state.esGratis)}
                onChange={(e) => setState({ ...state, esGratis: e.target.checked })}
              />
              <span>Membresía gratuita (ej. Bravísimo)</span>
            </label>
          </div>
        )}

        {/* Regla de acumulación */}
        <div
          style={{
            padding: 10,
            borderRadius: 9,
            border: "1px solid var(--line)",
            background: "var(--paper)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink)" }}>
            Regla de generación de puntos
          </div>
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 0.8fr 1fr 1fr", gap: 8 }}>
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Ganas</div>
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0.01"
                value={state.unidadesPorMonto}
                onChange={(e) => setState({ ...state, unidadesPorMonto: e.target.value })}
                style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13 }}
              />
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Moneda</div>
              <select
                value={state.monedaRegla}
                onChange={(e) => setState({ ...state, monedaRegla: e.target.value })}
                style={{ width: "100%", padding: "7px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13, background: "var(--card)" }}
              >
                <option value="DOP">RD$</option>
                <option value="USD">US$</option>
              </select>
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Por cada</div>
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0.01"
                value={state.montoPorUnidad}
                onChange={(e) => setState({ ...state, montoPorUnidad: e.target.value })}
                style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13 }}
              />
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Valor en RD$ c/u</div>
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="Ej. 1.00"
                value={state.valorPorUnidad}
                onChange={(e) => setState({ ...state, valorPorUnidad: e.target.value })}
                style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13 }}
              />
            </div>
          </div>

          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
            <span>
              Simulación · Un pago de <strong className="despensa-mono" style={{ color: "var(--ink)" }}>RD$3,000</strong> genera{" "}
              <strong className="despensa-mono" style={{ color: "var(--sage)" }}>
                +{formatearSaldoLealtad(simPuntos, state.unidad)}
              </strong>
              {simEqRD > 0 && state.unidad !== "cashback" ? ` (≈ ${formatMoneyRD(simEqRD)})` : ""}
            </span>
            {state.monedaRegla === "USD" && (
              <span className="despensa-mono" style={{ fontSize: 11 }}>
                Tasa ref: RD${Number(tasaUSD).toFixed(2)}/US$
              </span>
            )}
          </div>
        </div>

        <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: isEdit ? "1fr" : "1fr 1.6fr", gap: 8 }}>
          {!isEdit && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
                Saldo inicial ya acumulado
              </div>
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="0"
                value={state.saldoInicial}
                onChange={(e) => setState({ ...state, saldoInicial: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
            </div>
          )}
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
              Notas del plan (opcional)
            </div>
            <input
              placeholder="Ej. Vencen el 31 de marzo, canje mínimo 100 pts…"
              value={state.notas}
              onChange={(e) => setState({ ...state, notas: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Encabezado y plantillas rápidas */}
      <div
        style={{
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: 12,
          padding: "14px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div>
            <div className="despensa-tab-font" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)" }}>
              Programas de lealtad y puntos
            </div>
            <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 2 }}>
              {programasEnriquecidos.length > 0
                ? `${programasEnriquecidos.length} ${programasEnriquecidos.length === 1 ? "programa" : "programas"} · Valor acumulado estimado ${formatMoneyRD(totalValorRD)}`
                : "Configura tus tarjetas y membresías para acumular millas o puntos automáticamente en cada pago."}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {programasPropios.length > 0 && (
              <button
                type="button"
                disabled={sincronizando}
                onClick={handleSincronizarMovimientos}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 12px",
                  fontSize: 12.5,
                  fontWeight: 600,
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  cursor: sincronizando ? "wait" : "pointer",
                  whiteSpace: "nowrap",
                }}
                title="Revisa tus movimientos registrados y acredita millas o puntos que aún no se hayan sumado"
              >
                <RefreshCw size={13} />
                {sincronizando ? "Sincronizando…" : "Sincronizar movimientos"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setShowForm((s) => !s);
                setFormError(null);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                fontSize: 12.5,
                fontWeight: 600,
                borderRadius: 8,
                border: "none",
                background: "var(--ink)",
                color: "var(--paper)",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {showForm ? <X size={14} /> : <Plus size={14} />}
              {showForm ? "Cancelar" : "Nuevo programa"}
            </button>
          </div>
        </div>

        {syncMensaje && (
          <div
            style={{
              padding: "8px 11px",
              borderRadius: 8,
              background: "var(--sage-bg)",
              border: "1px solid var(--sage)",
              color: "var(--ink)",
              fontSize: 12,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span>{syncMensaje}</span>
            <button
              type="button"
              onClick={() => setSyncMensaje(null)}
              aria-label="Cerrar"
              style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", display: "inline-flex" }}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Plantillas rápidas de 1 clic */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11.5, color: "var(--ink-soft)", fontWeight: 600 }}>
            Plantillas rápidas:
          </span>
          {PLANTILLAS_LEALTAD.map((pl) => (
            <button
              key={pl.id}
              type="button"
              onClick={() => aplicarPlantilla(pl)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "5px 10px",
                fontSize: 12,
                fontWeight: 600,
                borderRadius: 7,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                color: "var(--ink)",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              <Plus size={12} /> {pl.label}
            </button>
          ))}
        </div>

        {showForm && (
          <div style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            {renderPlanFields(form, setForm, false)}
            {formError && <div style={{ fontSize: 12, color: "var(--stamp)", fontWeight: 600 }}>{formError}</div>}
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                onClick={handleCreate}
                disabled={saving}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 16px",
                  fontSize: 13,
                  fontWeight: 600,
                  borderRadius: 8,
                  border: "none",
                  background: "var(--sage)",
                  color: "#ffffff",
                  cursor: saving ? "wait" : "pointer",
                }}
              >
                <Check size={14} /> {saving ? "Guardando…" : "Guardar programa"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setForm(emptyForm());
                  setFormError(null);
                }}
                style={{
                  padding: "8px 14px",
                  fontSize: 12.5,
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

      {/* Lista de programas registrados */}
      {programasPropios.length === 0 && programasLegacy.length === 0 ? (
        <div
          style={{
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 12,
            padding: "2rem 1.25rem",
            textAlign: "center",
            color: "var(--ink-soft)",
            fontSize: 13,
          }}
        >
          <Award size={28} style={{ opacity: 0.45, marginBottom: 8 }} />
          <div style={{ fontWeight: 600, color: "var(--ink)", marginBottom: 4 }}>
            Todavía no tienes programas de lealtad activos
          </div>
          <div>
            Usa una plantilla rápida arriba (como <strong>Millas Popular</strong> o <strong>Club Bravísimo</strong>) o crea tu propio plan.
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {programasPropios.map((prog) => {
            const isEditing = editingId === prog.id;
            const isAjusteOpen = ajusteOpenId === prog.id;
            const isHistorialOpen = historialOpenId === prog.id;

            return (
              <div
                key={prog.id}
                style={{
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                  borderRadius: 12,
                  padding: "14px 16px",
                }}
              >
                {isEditing ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {renderPlanFields(editForm, setEditForm, true)}
                    {editError && <div style={{ fontSize: 12, color: "var(--stamp)", fontWeight: 600 }}>{editError}</div>}
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        onClick={handleSaveEdit}
                        disabled={editSaving}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "8px 16px",
                          fontSize: 13,
                          fontWeight: 600,
                          borderRadius: 8,
                          border: "none",
                          background: "var(--sage)",
                          color: "#ffffff",
                          cursor: editSaving ? "wait" : "pointer",
                        }}
                      >
                        <Check size={14} /> {editSaving ? "Guardando…" : "Guardar cambios"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setEditForm(null);
                          setEditError(null);
                        }}
                        style={{
                          padding: "8px 14px",
                          fontSize: 12.5,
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
                ) : (
                  <>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <MiniTarjetaLogoBadge
                        programa={prog}
                        tarjeta={prog.tarjeta}
                        entidad={prog.entidad}
                        entidades={entidades}
                        width={56}
                      />

                      <div style={{ flex: 1, minWidth: 160 }}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)" }}>
                          {prog.nombre}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 2 }}>
                          {[
                            prog.entidad?.name || prog.entidadName,
                            prog.tarjeta
                              ? `${prog.tarjeta.nombre}${prog.tarjeta.ultimos4 ? ` •••• ${prog.tarjeta.ultimos4}` : ""}`
                              : prog.esGratis
                                ? "Membresía gratis"
                                : prog.membresia?.nombre || prog.membresiaNombre || "Compras en la entidad",
                            describirReglaLealtad(prog),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </div>

                      <div style={{ textAlign: "right", minWidth: 110 }}>
                        <div
                          className="despensa-mono"
                          style={{ fontSize: 18, fontWeight: 700, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}
                        >
                          {formatearSaldoLealtad(prog.saldo, prog.unidad)}
                        </div>
                        {prog.equivalenciaRD > 0 && prog.unidad !== "cashback" && (
                          <div className="despensa-mono" style={{ fontSize: 11.5, color: "var(--sage)", fontWeight: 600 }}>
                            ≈ {formatMoneyRD(prog.equivalenciaRD)}
                          </div>
                        )}
                      </div>
                    </div>

                    {prog.notas && (
                      <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 8 }}>
                        {prog.notas}
                      </div>
                    )}

                    {/* Barra de acciones */}
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                        marginTop: 12,
                        paddingTop: 10,
                        borderTop: "1px solid var(--line-soft)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={() => {
                            if (isAjusteOpen && ajusteTipo === "canje") {
                              setAjusteOpenId(null);
                            } else {
                              setAjusteOpenId(prog.id);
                              setAjusteTipo("canje");
                              setAjustePuntos("");
                              setAjusteNota("");
                            }
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "5px 10px",
                            fontSize: 12,
                            fontWeight: 600,
                            borderRadius: 7,
                            border: "1px solid var(--line)",
                            background: isAjusteOpen && ajusteTipo === "canje" ? "var(--ink)" : "var(--paper)",
                            color: isAjusteOpen && ajusteTipo === "canje" ? "var(--card)" : "var(--ink)",
                            cursor: "pointer",
                          }}
                        >
                          <Gift size={13} /> Canjear
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isAjusteOpen && ajusteTipo === "ajuste") {
                              setAjusteOpenId(null);
                            } else {
                              setAjusteOpenId(prog.id);
                              setAjusteTipo("ajuste");
                              setAjustePuntos("");
                              setAjusteNota("");
                            }
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "5px 10px",
                            fontSize: 12,
                            fontWeight: 600,
                            borderRadius: 7,
                            border: "1px solid var(--line)",
                            background: isAjusteOpen && ajusteTipo === "ajuste" ? "var(--ink)" : "var(--paper)",
                            color: isAjusteOpen && ajusteTipo === "ajuste" ? "var(--card)" : "var(--ink)",
                            cursor: "pointer",
                          }}
                        >
                          <SlidersHorizontal size={13} /> Ajustar saldo
                        </button>
                        <button
                          type="button"
                          onClick={() => setHistorialOpenId(isHistorialOpen ? null : prog.id)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "5px 9px",
                            fontSize: 12,
                            borderRadius: 7,
                            border: "1px solid var(--line)",
                            background: "transparent",
                            color: "var(--ink-soft)",
                            cursor: "pointer",
                          }}
                        >
                          Historial ({(prog.historial || []).length})
                          {isHistorialOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </button>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--ink-soft)", cursor: "pointer" }}>
                          <span>{prog.activo ? "Activo" : "Pausado"}</span>
                          <Switch
                            checked={prog.activo}
                            onChange={(nextVal) => updateProgramaLealtad(prog.id, { activo: nextVal })}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(prog.id);
                            setEditForm(toEditForm(prog));
                            setEditError(null);
                          }}
                          title="Editar programa"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: 28,
                            height: 28,
                            borderRadius: 6,
                            border: "1px solid var(--line)",
                            background: "var(--paper)",
                            color: "var(--ink-soft)",
                            cursor: "pointer",
                          }}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (await confirm(`¿Eliminar el programa "${prog.nombre}"?`)) {
                              await deleteProgramaLealtad(prog.id);
                            }
                          }}
                          title="Eliminar programa"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: 28,
                            height: 28,
                            borderRadius: 6,
                            border: "1px solid var(--line)",
                            background: "var(--paper)",
                            color: "var(--stamp)",
                            cursor: "pointer",
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Panel rápido de canje o ajuste */}
                    {isAjusteOpen && (
                      <div
                        style={{
                          marginTop: 10,
                          padding: 10,
                          borderRadius: 8,
                          background: "var(--paper)",
                          border: "1px solid var(--line)",
                          display: "flex",
                          gap: 8,
                          flexWrap: "wrap",
                          alignItems: "center",
                        }}
                      >
                        <input
                          className="despensa-mono"
                          type="number"
                          step="0.01"
                          placeholder={ajusteTipo === "canje" ? "Cantidad a canjear" : "Ej. +500 o -100"}
                          value={ajustePuntos}
                          onChange={(e) => setAjustePuntos(e.target.value)}
                          style={{ width: 150, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5 }}
                        />
                        <input
                          placeholder={ajusteTipo === "canje" ? "Motivo del canje (ej. compra en caja)" : "Motivo del ajuste"}
                          value={ajusteNota}
                          onChange={(e) => setAjusteNota(e.target.value)}
                          style={{ flex: 1, minWidth: 160, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5 }}
                        />
                        <button
                          type="button"
                          disabled={ajusteSaving || !ajustePuntos}
                          onClick={() => handleConfirmAjuste(prog)}
                          style={{
                            padding: "7px 12px",
                            fontSize: 12,
                            fontWeight: 600,
                            borderRadius: 7,
                            border: "none",
                            background: "var(--sage)",
                            color: "#fff",
                            cursor: ajusteSaving ? "wait" : "pointer",
                          }}
                        >
                          {ajusteSaving ? "Aplicando…" : ajusteTipo === "canje" ? "Registrar canje" : "Aplicar ajuste"}
                        </button>
                      </div>
                    )}

                    {/* Historial de acumulación y canjes */}
                    {isHistorialOpen && (
                      <div style={{ marginTop: 10, borderTop: "1px solid var(--line-soft)", paddingTop: 8 }}>
                        {(prog.historial || []).length === 0 ? (
                          <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                            Aún no hay movimientos registrados para este programa.
                          </div>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {(prog.historial || []).slice(0, 12).map((h) => {
                              const positivo = Number(h.puntos) >= 0;
                              return (
                                <div
                                  key={h.id}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                    fontSize: 12,
                                    padding: "4px 0",
                                    borderBottom: "1px solid var(--line-soft)",
                                  }}
                                >
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ color: "var(--ink)", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                      {h.descripcion || "Movimiento"}
                                    </div>
                                    <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                                      {h.fecha}{h.monto > 0 ? ` · Pago de ${formatMoneyRD(h.monto)}` : ""}
                                    </div>
                                  </div>
                                  <span
                                    className="despensa-mono"
                                    style={{
                                      fontWeight: 700,
                                      color: positivo ? "var(--sage)" : "var(--stamp)",
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    {positivo ? "+" : ""}
                                    {formatearSaldoLealtad(h.puntos, prog.unidad)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}

          {programasLegacy.map((prog) => (
            <div
              key={prog.id}
              style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 12,
                padding: "14px 16px",
                display: "flex",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <MiniTarjetaLogoBadge
                programa={prog}
                entidad={prog.entidad}
                entidades={entidades}
                width={56}
              />
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: "var(--ink)" }}>{prog.nombre}</div>
                <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 2 }}>
                  {prog.entidadName} · Tarjeta de afiliado en Entidades · {describirReglaLealtad(prog)}
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="despensa-mono" style={{ fontSize: 17, fontWeight: 700, color: "var(--ink)" }}>
                  {formatearSaldoLealtad(prog.saldo, prog.unidad)}
                </div>
                {prog.equivalenciaRD > 0 && (
                  <div className="despensa-mono" style={{ fontSize: 11.5, color: "var(--sage)", fontWeight: 600 }}>
                    ≈ {formatMoneyRD(prog.equivalenciaRD)}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
