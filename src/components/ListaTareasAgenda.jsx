import React, { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { addEvento, deleteEvento, updateEventoEstado } from "../lib/db";
import { confirm } from "../lib/confirm";
import { IconoAgendaListaTarea } from "./AgendaFlatIcons.jsx";

function etiquetaFecha(fecha, hoy) {
  if (!fecha) return { texto: "Sin fecha", vencida: false };
  const dias = Math.round((new Date(`${fecha}T00:00:00`) - new Date(`${hoy}T00:00:00`)) / 86400000);
  if (dias === 0) return { texto: "Hoy", vencida: false };
  if (dias === 1) return { texto: "Mañana", vencida: false };
  const [, m, d] = fecha.split("-");
  return { texto: dias < 0 ? `Atrasada · ${d}/${m}` : `${d}/${m}`, vencida: dias < 0 };
}

// Lista de tareas de la agenda: son eventos de tipo "Tarea", así que también
// salen en su día del calendario y en los avisos.
export default function ListaTareasAgenda({ eventos = [], hoy, fechaSugerida }) {
  const [texto, setTexto] = useState("");
  const [fecha, setFecha] = useState(fechaSugerida || hoy);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [verHechas, setVerHechas] = useState(false);

  useEffect(() => setFecha(fechaSugerida || hoy), [fechaSugerida, hoy]);

  const { pendientes, hechas } = useMemo(() => {
    const tareas = (eventos || []).filter((e) => e.tipo === "Tarea" && e.estado !== "Cancelado");
    const porFecha = (a, b) => `${a.fecha || "9"}${a.hora || ""}`.localeCompare(`${b.fecha || "9"}${b.hora || ""}`);
    return {
      pendientes: tareas.filter((t) => t.estado !== "Completado").sort(porFecha),
      hechas: tareas.filter((t) => t.estado === "Completado").sort(porFecha).reverse(),
    };
  }, [eventos]);

  const ejecutar = async (accion) => {
    setError("");
    try {
      await accion();
      return true;
    } catch (err) {
      setError(err?.message || "No se pudo guardar. Intenta de nuevo.");
      return false;
    }
  };

  const agregar = async (e) => {
    e.preventDefault();
    const titulo = texto.trim();
    if (!titulo || guardando) return;
    setGuardando(true);
    const ok = await ejecutar(() => addEvento({ titulo, tipo: "Tarea", fecha: fecha || hoy, diasAviso: 0 }));
    if (ok) setTexto("");
    setGuardando(false);
  };

  const borrar = async (t) => {
    if (await confirm(`¿Eliminar la tarea "${t.titulo}"?`)) await ejecutar(() => deleteEvento(t.id));
  };

  const renderTarea = (t) => {
    const hecha = t.estado === "Completado";
    const cuando = etiquetaFecha(t.fecha, hoy);
    return (
      <li key={t.id} style={{ display: "flex", alignItems: "center", gap: 4, borderTop: "1px solid var(--line-soft)" }}>
        <button
          type="button"
          role="checkbox"
          aria-checked={hecha}
          onClick={() => ejecutar(() => updateEventoEstado(t.id, hecha ? "Pendiente" : "Completado"))}
          style={{ flex: 1, minWidth: 0, minHeight: 44, display: "flex", alignItems: "center", gap: 10, padding: "6px 0", background: "transparent", border: "none", textAlign: "left", cursor: "pointer", color: "var(--ink)" }}
        >
          <span
            style={{ width: 22, height: 22, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 6, border: `1.5px solid ${hecha ? "var(--sage)" : "var(--ink-soft)"}`, background: hecha ? "var(--sage)" : "transparent", color: "#fff" }}
          >
            {hecha && <Check size={14} strokeWidth={3} />}
          </span>
          <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, overflowWrap: "anywhere", textDecoration: hecha ? "line-through" : "none", color: hecha ? "var(--ink-soft)" : "var(--ink)" }}>
            {t.titulo}
          </span>
          {!hecha && (
            <span style={{ fontSize: 11.5, fontWeight: 600, whiteSpace: "nowrap", color: cuando.vencida ? "var(--stamp)" : "var(--ink-soft)" }}>
              {cuando.texto}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => borrar(t)}
          aria-label={`Eliminar ${t.titulo}`}
          style={{ width: 36, height: 44, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer" }}
        >
          <Trash2 size={14} />
        </button>
      </li>
    );
  };

  const campo = { padding: "9px 10px", fontSize: 16, border: "1px solid var(--line)", borderRadius: 8, background: "var(--card)", color: "var(--ink)", minWidth: 0 };

  return (
    <section aria-label="Mis tareas" style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 12, marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <IconoAgendaListaTarea size={16} style={{ color: "var(--sage)" }} />
        <span className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 700 }}>Mis tareas</span>
        <span style={{ fontSize: 11.5, color: "var(--ink-soft)", marginLeft: "auto" }}>
          {pendientes.length === 1 ? "1 pendiente" : `${pendientes.length} pendientes`}
        </span>
      </div>

      <form onSubmit={agregar} style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: pendientes.length ? 8 : 0 }}>
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Nueva tarea"
          aria-label="Nueva tarea"
          maxLength={200}
          style={{ ...campo, flex: "1 1 180px" }}
        />
        <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} aria-label="Fecha de la tarea" style={{ ...campo, flex: "1 1 130px" }} />
        <button
          type="submit"
          disabled={!texto.trim() || guardando}
          style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, minHeight: 42, padding: "0 14px", fontSize: 13, fontWeight: 600, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: texto.trim() && !guardando ? "pointer" : "not-allowed", opacity: texto.trim() && !guardando ? 1 : 0.55 }}
        >
          <Plus size={15} /> {guardando ? "Agregando…" : "Agregar"}
        </button>
      </form>
      {error && <div role="alert" style={{ fontSize: 12, color: "var(--stamp)", marginBottom: 6 }}>{error}</div>}

      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{pendientes.map(renderTarea)}</ul>

      {hechas.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setVerHechas((v) => !v)}
            aria-expanded={verHechas}
            style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 8, minHeight: 32, padding: 0, fontSize: 12, fontWeight: 600, background: "transparent", color: "var(--ink-soft)", border: "none", cursor: "pointer" }}
          >
            {verHechas ? <ChevronUp size={13} /> : <ChevronDown size={13} />} Hechas ({hechas.length})
          </button>
          {verHechas && <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{hechas.slice(0, 30).map(renderTarea)}</ul>}
        </>
      )}
    </section>
  );
}
