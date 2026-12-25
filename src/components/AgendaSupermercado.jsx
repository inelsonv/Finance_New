import React, { useMemo, useState } from "react";
import {
  Clock,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Check,
} from "lucide-react";
import {
  IconoAgendaCalendario,
  IconoAgendaCheck,
  IconoAgendaAlerta,
  IconoAgendaError,
  IconoAgendaTienda,
  IconoAgendaAuto,
  IconoAgendaDestello,
} from "./AgendaFlatIcons.jsx";
import {
  addEvento,
  deleteEvento,
  updateEventoEstado,
  addReporteSupermercado,
  deleteReporteSupermercado,
} from "../lib/db";
import {
  detectarSupermercados,
  SUPERMERCADOS_SUGERIDOS_DEFAULT,
  hoyLocalStr,
  horaActualStr,
  obtenerBloqueHorario,
  diaSemanaDeFecha,
  formatearHora12,
  evaluarMomentoCompra,
  sugerirProximosDias,
  DIAS_SEMANA_NOMBRE,
} from "../lib/supermercadoAfluencia";
import { confirm } from "../lib/confirm";

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = String(dateStr).split("-");
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

const NIVEL_STYLE = {
  optimo: {
    bg: "var(--sage-bg)",
    border: "var(--sage)",
    color: "var(--sage)",
    icon: IconoAgendaCheck,
  },
  moderado: {
    bg: "var(--amber-bg)",
    border: "var(--amber)",
    color: "var(--amber)",
    icon: IconoAgendaAlerta,
  },
  evitar: {
    bg: "var(--stamp-bg)",
    border: "var(--stamp)",
    color: "var(--stamp)",
    icon: IconoAgendaError,
  },
};

export default function AgendaSupermercado({
  entidades = [],
  eventos = [],
  reportes = [],
  diasCobro = [15, 30],
  ordenActiva = null,
}) {
  const supermercadosEntidad = useMemo(() => detectarSupermercados(entidades), [entidades]);

  const opcionesSuper = useMemo(() => {
    if (supermercadosEntidad.length > 0) return supermercadosEntidad;
    return SUPERMERCADOS_SUGERIDOS_DEFAULT.map((nombre) => ({
      id: null,
      nombre,
      esBravo: /bravo/i.test(nombre),
    }));
  }, [supermercadosEntidad]);

  const [superNombre, setSuperNombre] = useState(() => opcionesSuper[0]?.nombre || "Supermercados Bravo");
  const [fecha, setFecha] = useState(() => hoyLocalStr());
  const [hora, setHora] = useState("09:00");
  const [vincularOrden, setVincularOrden] = useState(Boolean(ordenActiva));
  const [notasAgenda, setNotasAgenda] = useState("");
  const [guardandoAgenda, setGuardandoAgenda] = useState(false);
  const [mensajeAgenda, setMensajeAgenda] = useState(null);

  // Registro de afluencia de visita real
  const [mostrarFormReporte, setMostrarFormReporte] = useState(false);
  const [repFecha, setRepFecha] = useState(() => hoyLocalStr());
  const [repHora, setRepHora] = useState(() => horaActualStr());
  const [repNivel, setRepNivel] = useState("lleno"); // tranquilo | moderado | lleno
  const [repParqueo, setRepParqueo] = useState("pocos"); // libre | pocos | lleno
  const [repNota, setRepNota] = useState("");
  const [guardandoRep, setGuardandoRep] = useState(false);
  const [historialAbierto, setHistorialAbierto] = useState(false);

  const superSeleccionado = useMemo(
    () => opcionesSuper.find((o) => o.nombre === superNombre) || { id: null, nombre: superNombre },
    [opcionesSuper, superNombre]
  );

  const evaluacion = useMemo(
    () =>
      evaluarMomentoCompra({
        supermercadoNombre: superNombre,
        fecha,
        hora,
        reportes,
        diasCobro,
      }),
    [superNombre, fecha, hora, reportes, diasCobro]
  );

  const proximosDias = useMemo(
    () =>
      sugerirProximosDias({
        supermercadoNombre: superNombre,
        reportes,
        diasCobro,
        cantidadDias: 7,
      }),
    [superNombre, reportes, diasCobro]
  );

  const visitasAgendadas = useMemo(() => {
    const hoy = hoyLocalStr();
    return (eventos || [])
      .filter((e) => e.tipo === "Compra en supermercado" && e.estado !== "Cancelado" && (!e.fecha || e.fecha >= hoy || e.estado === "Pendiente"))
      .sort((a, b) => `${a.fecha || ""}${a.hora || ""}`.localeCompare(`${b.fecha || ""}${b.hora || ""}`));
  }, [eventos]);

  const st = NIVEL_STYLE[evaluacion.nivel] || NIVEL_STYLE.moderado;
  const EvalIcon = st.icon;

  const handleAgendar = async (e) => {
    e.preventDefault();
    if (!fecha || !superNombre.trim()) return;
    setGuardandoAgenda(true);
    setMensajeAgenda(null);
    try {
      const partesNota = [];
      if (vincularOrden && ordenActiva?.folio) {
        partesNota.push(`Orden: ${ordenActiva.folio} (${(ordenActiva.items || []).length} productos)`);
      }
      partesNota.push(`Afluencia estimada: ${evaluacion.etiqueta} (${evaluacion.tiempoEstimado})`);
      if (notasAgenda.trim()) partesNota.push(notasAgenda.trim());

      await addEvento({
        titulo: `Compra en ${superNombre.trim()}`,
        tipo: "Compra en supermercado",
        fecha,
        hora,
        entidadId: superSeleccionado.id || null,
        entidadName: superNombre.trim(),
        diasAviso: 1,
        estado: "Pendiente",
        ordenId: vincularOrden && ordenActiva?.id ? ordenActiva.id : null,
        ordenFolio: vincularOrden && ordenActiva?.folio ? ordenActiva.folio : null,
        notas: partesNota.join(" · "),
      });
      setNotasAgenda("");
      setMensajeAgenda({
        tipo: "ok",
        texto: `Agendada en tu calendario para el ${formatDateDisplay(fecha)} a las ${formatearHora12(hora)}.`,
      });
    } catch (err) {
      setMensajeAgenda({ tipo: "error", texto: "No se pudo agendar la visita. Intenta nuevamente." });
    } finally {
      setGuardandoAgenda(false);
    }
  };

  const handleGuardarReporte = async (e) => {
    e.preventDefault();
    if (!repFecha || !superNombre.trim()) return;
    setGuardandoRep(true);
    try {
      const bloque = obtenerBloqueHorario(repHora);
      await addReporteSupermercado({
        supermercadoId: superSeleccionado.id || null,
        supermercadoNombre: superNombre.trim(),
        fecha: repFecha,
        hora: repHora,
        diaSemana: diaSemanaDeFecha(repFecha),
        bloqueHorario: bloque.id,
        nivel: repNivel,
        parqueo: repParqueo,
        nota: repNota,
      });
      setRepNota("");
      setMostrarFormReporte(false);
      setMensajeAgenda({
        tipo: "ok",
        texto: `Reporte guardado. Ya lo tomamos en cuenta para sugerirte mejores días en ${superNombre.trim()}.`,
      });
    } finally {
      setGuardandoRep(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Selector de supermercado + Fecha / Hora + Evaluación */}
      <div
        style={{
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: 12,
          padding: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, "--nav-icon-cutout": "var(--card)" }}>
            <IconoAgendaCalendario size={17} style={{ color: "var(--sage)" }} />
            <span className="despensa-tab-font" style={{ fontSize: 15, fontWeight: 700 }}>
              Agendar día de compra
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setRepFecha(hoyLocalStr());
              setRepHora(horaActualStr());
              setMostrarFormReporte((v) => !v);
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 11px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 8,
              background: mostrarFormReporte ? "var(--line-soft)" : "var(--amber-bg)",
              color: mostrarFormReporte ? "var(--ink)" : "var(--amber)",
              border: mostrarFormReporte ? "1px solid var(--line)" : "1px solid color-mix(in srgb, var(--amber) 35%, var(--line))",
              cursor: "pointer",
              "--cal-icon-cutout": mostrarFormReporte ? "var(--line-soft)" : "var(--amber-bg)",
            }}
          >
            <IconoAgendaAuto size={14} />
            {mostrarFormReporte ? "Cancelar reporte" : "Reportar cómo está hoy"}
          </button>
        </div>

        {/* Formulario rápido de reporte de afluencia */}
        {mostrarFormReporte && (
          <form
            onSubmit={handleGuardarReporte}
            style={{
              background: "var(--paper)",
              borderRadius: 10,
              padding: 12,
              marginBottom: 14,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>
              ¿Cómo encontraste <span style={{ color: "var(--sage)" }}>{superNombre}</span>?
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "var(--ink-soft)" }}>
                Fecha
                <input
                  type="date"
                  value={repFecha}
                  onChange={(e) => setRepFecha(e.target.value)}
                  required
                  style={{ padding: "7px 9px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", fontSize: 12.5 }}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "var(--ink-soft)" }}>
                Hora
                <input
                  type="time"
                  value={repHora}
                  onChange={(e) => setRepHora(e.target.value)}
                  required
                  style={{ padding: "7px 9px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", fontSize: 12.5 }}
                />
              </label>
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>Afluencia dentro</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  { id: "tranquilo", label: "Tranquilo", bg: "var(--sage-bg)", color: "var(--sage)" },
                  { id: "moderado", label: "Moderado", bg: "var(--amber-bg)", color: "var(--amber)" },
                  { id: "lleno", label: "Repleto", bg: "var(--stamp-bg)", color: "var(--stamp)" },
                ].map((op) => {
                  const sel = repNivel === op.id;
                  return (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => setRepNivel(op.id)}
                      style={{
                        flex: "1 1 85px",
                        padding: "7px 10px",
                        borderRadius: 8,
                        border: sel ? `1.5px solid ${op.color}` : "1px solid var(--line)",
                        background: sel ? op.bg : "var(--card)",
                        color: sel ? op.color : "var(--ink)",
                        fontSize: 12.5,
                        fontWeight: sel ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      {op.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>Parqueo</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  { id: "libre", label: "Libre" },
                  { id: "pocos", label: "Pocos espacios" },
                  { id: "lleno", label: "Lleno" },
                ].map((op) => {
                  const sel = repParqueo === op.id;
                  return (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => setRepParqueo(op.id)}
                      style={{
                        flex: "1 1 95px",
                        padding: "6px 10px",
                        borderRadius: 8,
                        border: sel ? "1.5px solid var(--sage)" : "1px solid var(--line)",
                        background: sel ? "var(--sage-bg)" : "var(--card)",
                        color: sel ? "var(--sage)" : "var(--ink)",
                        fontSize: 12,
                        fontWeight: sel ? 600 : 500,
                        cursor: "pointer",
                      }}
                    >
                      {op.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <input
              placeholder="Nota opcional (ej. fila larga en cajas rápidas)"
              value={repNota}
              onChange={(e) => setRepNota(e.target.value)}
              style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", fontSize: 12.5 }}
            />

            <button
              type="submit"
              disabled={guardandoRep}
              style={{
                padding: "9px 14px",
                borderRadius: 8,
                border: "none",
                background: "var(--sage)",
                color: "#fff",
                fontSize: 13,
                fontWeight: 600,
                cursor: guardandoRep ? "wait" : "pointer",
                alignSelf: "flex-start",
              }}
            >
              {guardandoRep ? "Guardando…" : "Guardar reporte"}
            </button>
          </form>
        )}

        <form onSubmit={handleAgendar} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, color: "var(--ink-soft)" }}>
              Supermercado
              <div style={{ position: "relative", "--cal-icon-cutout": "var(--paper)" }}>
                <IconoAgendaTienda size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--ink-soft)", pointerEvents: "none" }} />
                <select
                  value={superNombre}
                  onChange={(e) => setSuperNombre(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 10px 8px 30px",
                    borderRadius: 8,
                    border: "1px solid var(--line)",
                    background: "var(--paper)",
                    fontSize: 13,
                    color: "var(--ink)",
                  }}
                >
                  {opcionesSuper.map((op) => (
                    <option key={op.nombre} value={op.nombre}>
                      {op.nombre}
                    </option>
                  ))}
                </select>
              </div>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, color: "var(--ink-soft)" }}>
              Fecha
              <input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                required
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  fontSize: 13,
                  color: "var(--ink)",
                }}
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, color: "var(--ink-soft)" }}>
              Hora estimada
              <input
                type="time"
                value={hora}
                onChange={(e) => setHora(e.target.value)}
                required
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  fontSize: 13,
                  color: "var(--ink)",
                }}
              />
            </label>
          </div>

          {/* Semáforo inteligente de conveniencia */}
          <div
            style={{
              background: st.bg,
              border: `1px solid ${st.border}`,
              borderRadius: 10,
              padding: "11px 13px",
              display: "flex",
              flexDirection: "column",
              gap: 6,
              "--cal-icon-cutout": st.bg,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 7, color: st.color, fontWeight: 700, fontSize: 13.5 }}>
                <EvalIcon size={17} />
                <span>{evaluacion.etiqueta}</span>
              </div>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "var(--ink-soft)" }}>
                <Clock size={12} />
                <span>{evaluacion.tiempoEstimado}</span>
              </div>
            </div>
            {evaluacion.razones.length > 0 && (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.2, color: "var(--ink)", lineHeight: 1.45 }}>
                {evaluacion.razones.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            )}
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
              {evaluacion.basadoEnReportes
                ? "Ajustado con tus propios reportes de visita en este supermercado."
                : "Basado en patrones habituales del horario, día y quincena. Reporta tus visitas para personalizarlo."}
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <input
              placeholder="Nota opcional (ej. llevar fundas reutilizables)"
              value={notasAgenda}
              onChange={(e) => setNotasAgenda(e.target.value)}
              style={{
                flex: "1 1 220px",
                padding: "8px 10px",
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                fontSize: 12.5,
              }}
            />
            {ordenActiva && (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--ink)", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={vincularOrden}
                  onChange={(e) => setVincularOrden(e.target.checked)}
                />
                Vincular orden {ordenActiva.folio}
              </label>
            )}
            <button
              type="submit"
              disabled={guardandoAgenda}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "9px 16px",
                borderRadius: 8,
                border: "none",
                background: "var(--sage)",
                color: "#fff",
                fontSize: 13,
                fontWeight: 600,
                cursor: guardandoAgenda ? "wait" : "pointer",
              }}
            >
              <Plus size={14} /> {guardandoAgenda ? "Agendando…" : "Agendar en calendario"}
            </button>
          </div>

          {mensajeAgenda && (
            <div
              style={{
                fontSize: 12,
                padding: "8px 11px",
                borderRadius: 8,
                background: mensajeAgenda.tipo === "ok" ? "var(--sage-bg)" : "var(--stamp-bg)",
                color: mensajeAgenda.tipo === "ok" ? "var(--sage)" : "var(--stamp)",
              }}
            >
              {mensajeAgenda.texto}
            </div>
          )}
        </form>
      </div>

      {/* Sugerencias de próximos 7 días */}
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8, padding: "0 2px" }}>
          <IconoAgendaDestello size={14} style={{ color: "var(--sage)" }} />
          <span className="despensa-tab-font" style={{ fontSize: 11.5, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.03em", color: "var(--ink-soft)" }}>
            Mejores días para ir a {superNombre} (próximos 7 días)
          </span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(126px, 1fr))", gap: 8 }}>
          {proximosDias.map((d) => {
            const dst = NIVEL_STYLE[d.evaluacion.nivel] || NIVEL_STYLE.moderado;
            const seleccionado = fecha === d.fecha && hora === d.mejorHora;
            return (
              <button
                key={d.fecha}
                type="button"
                onClick={() => {
                  setFecha(d.fecha);
                  setHora(d.mejorHora);
                }}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 4,
                  padding: "10px 11px",
                  borderRadius: 10,
                  background: seleccionado ? dst.bg : "var(--card)",
                  border: seleccionado ? `1.5px solid ${dst.border}` : d.recomendado ? `1px solid ${dst.border}` : "1px solid var(--line)",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                    {d.esHoy ? "Hoy" : d.esManana ? "Mañana" : `${d.diaCorto} ${d.diaNumero}`}
                  </span>
                  {d.recomendado && (
                    <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 5px", borderRadius: 6, background: "var(--sage)", color: "#fff" }}>
                      Mejor
                    </span>
                  )}
                </div>
                <span className="despensa-mono" style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                  {formatearHora12(d.mejorHora)}
                </span>
                <span style={{ fontSize: 10.5, fontWeight: 600, color: dst.color }}>
                  {d.evaluacion.nivel === "optimo" ? "Conviene" : d.evaluacion.nivel === "moderado" ? "Moderado" : "Lleno"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Visitas agendadas */}
      {visitasAgendadas.length > 0 && (
        <div>
          <div className="despensa-tab-font" style={{ fontSize: 11.5, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.03em", color: "var(--ink-soft)", marginBottom: 6, padding: "0 2px" }}>
            Próximas visitas agendadas ({visitasAgendadas.length})
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {visitasAgendadas.map((ev) => {
              const completada = ev.estado === "Completado";
              return (
                <div key={ev.id} className={`despensa-orden-item-row${completada ? " despensa-orden-item-row--checked" : ""}`}>
                  <button
                    type="button"
                    onClick={() => updateEventoEstado(ev.id, completada ? "Pendiente" : "Completado")}
                    title={completada ? "Marcar pendiente" : "Marcar completada"}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: "50%",
                      border: completada ? "none" : "2px solid var(--ink-soft)",
                      background: completada ? "var(--sage)" : "transparent",
                      color: "#fff",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    {completada && <Check size={14} />}
                  </button>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, textDecoration: completada ? "line-through" : "none", color: completada ? "var(--ink-soft)" : "var(--ink)" }}>
                      {ev.titulo}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 1 }}>
                      {formatDateDisplay(ev.fecha)}
                      {ev.hora ? ` · ${formatearHora12(ev.hora)}` : ""}
                      {ev.notas ? ` · ${ev.notas}` : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await confirm("¿Eliminar esta visita agendada?")) deleteEvento(ev.id);
                    }}
                    title="Eliminar visita"
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 8,
                      border: "none",
                      background: "transparent",
                      color: "var(--stamp)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Historial plegado de reportes de afluencia */}
      {reportes.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setHistorialAbierto((v) => !v)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              padding: "8px 4px",
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "var(--ink-soft)",
            }}
          >
            <span className="despensa-tab-font" style={{ fontSize: 11.5, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.03em" }}>
              Tus reportes de afluencia ({reportes.length})
            </span>
            {historialAbierto ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {historialAbierto && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
              {reportes.map((r) => {
                const rst =
                  r.nivel === "lleno"
                    ? { bg: "var(--stamp-bg)", color: "var(--stamp)", label: "Repleto" }
                    : r.nivel === "moderado"
                    ? { bg: "var(--amber-bg)", color: "var(--amber)", label: "Moderado" }
                    : { bg: "var(--sage-bg)", color: "var(--sage)", label: "Tranquilo" };
                return (
                  <div key={r.id} className="despensa-orden-item-row" style={{ minHeight: 48 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 13.5, fontWeight: 600 }}>{r.supermercadoNombre}</span>
                        <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 12, background: rst.bg, color: rst.color }}>
                          {rst.label}
                        </span>
                        {r.parqueo && (
                          <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                            Parqueo: {r.parqueo === "pocos" ? "pocos espacios" : r.parqueo}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
                        {DIAS_SEMANA_NOMBRE[r.diaSemana] || ""} {formatDateDisplay(r.fecha)}
                        {r.hora ? ` · ${formatearHora12(r.hora)}` : ""}
                        {r.nota ? ` · ${r.nota}` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteReporteSupermercado(r.id)}
                      title="Eliminar reporte"
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 7,
                        border: "none",
                        background: "transparent",
                        color: "var(--stamp)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
