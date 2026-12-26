import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  MessageCircle,
  RotateCcw,
  ThumbsUp,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { EMPLEADOS_AGENTES } from "../lib/agentesConfig";
import {
  FEED_DISMISSED_KEY,
  FEED_LIKED_KEY,
  FEED_MUTED_AGENTS_KEY,
  FEED_SAVED_KEY,
  generarPublicacionesAgentes,
  guardarSetLocal,
  leerSetLocal,
} from "../lib/feedAgentesData";
import EmpleadoAvatar from "./EmpleadoAvatar.jsx";

export default function PerfilAgente({
  agenteId = "asistente-personal",
  prestamos = [],
  tarjetas = [],
  fuentesIngreso = [],
  movimientos = [],
  cuentas = [],
  presupuesto = null,
  contratos = [],
  eventos = [],
  checklistTodos = {},
  diasCobro,
  products = [],
  metasAhorro = [],
  habitos = [],
  habitosRegistro = [],
  saludControles = [],
  tipoCambio = null,
  isOwner = false,
  onBack,
  onSelectAgent,
  onNavigate,
}) {
  const [subTab, setSubTab] = useState("publicaciones");
  const [dismissed, setDismissed] = useState(() => leerSetLocal(FEED_DISMISSED_KEY));
  const [saved, setSaved] = useState(() => leerSetLocal(FEED_SAVED_KEY));
  const [liked, setLiked] = useState(() => leerSetLocal(FEED_LIKED_KEY));
  const [mutedAgents, setMutedAgents] = useState(() => leerSetLocal(FEED_MUTED_AGENTS_KEY));

  // Resuelve el agente actual con resguardo si un no-propietario intenta abrir Mateo
  const resolvedId =
    agenteId === "compras" && !isOwner
      ? "asistente-personal"
      : EMPLEADOS_AGENTES[agenteId]
        ? agenteId
        : "asistente-personal";

  const agente = EMPLEADOS_AGENTES[resolvedId];

  const otrosAgentes = useMemo(() => {
    const lista = [
      EMPLEADOS_AGENTES["asistente-personal"],
      EMPLEADOS_AGENTES.financiero,
    ];
    if (isOwner) lista.push(EMPLEADOS_AGENTES.compras);
    return lista.filter((a) => a.id !== agente.id);
  }, [isOwner, agente.id]);

  const todasPublicaciones = useMemo(
    () =>
      generarPublicacionesAgentes({
        prestamos,
        tarjetas,
        fuentesIngreso,
        movimientos,
        cuentas,
        presupuesto,
        contratos,
        eventos,
        checklistTodos,
        diasCobro,
        products,
        metasAhorro,
        habitos,
        habitosRegistro,
        saludControles,
        tipoCambio,
        isOwner,
      }),
    [
      prestamos,
      tarjetas,
      fuentesIngreso,
      movimientos,
      cuentas,
      presupuesto,
      contratos,
      eventos,
      checklistTodos,
      diasCobro,
      products,
      metasAhorro,
      habitos,
      habitosRegistro,
      saludControles,
      tipoCambio,
      isOwner,
    ]
  );

  const publicacionesAgente = useMemo(
    () => todasPublicaciones.filter((p) => p.agenteId === agente.id),
    [todasPublicaciones, agente.id]
  );

  const guardadasAgente = useMemo(
    () => publicacionesAgente.filter((p) => saved.has(p.id)).length,
    [publicacionesAgente, saved]
  );

  const ocultasAgente = useMemo(
    () => publicacionesAgente.filter((p) => dismissed.has(p.id)).length,
    [publicacionesAgente, dismissed]
  );

  const siguiendo = !mutedAgents.has(agente.id);

  const toggleSeguir = () => {
    setMutedAgents((prev) => {
      const next = new Set(prev);
      if (next.has(agente.id)) next.delete(agente.id);
      else next.add(agente.id);
      guardarSetLocal(FEED_MUTED_AGENTS_KEY, next);
      return next;
    });
  };

  const toggleSaved = (id) => {
    setSaved((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      guardarSetLocal(FEED_SAVED_KEY, next);
      return next;
    });
  };

  const toggleLiked = (id) => {
    setLiked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      guardarSetLocal(FEED_LIKED_KEY, next);
      return next;
    });
  };

  const restaurarDeEsteAgente = () => {
    setDismissed((prev) => {
      const next = new Set(prev);
      for (const p of publicacionesAgente) {
        next.delete(p.id);
      }
      guardarSetLocal(FEED_DISMISSED_KEY, next);
      return next;
    });
  };

  const abrirChatAgente = () => {
    if (!onNavigate) return;
    if (agente.tieneChat) {
      onNavigate("agentes", { agenteId: agente.id });
    } else {
      onNavigate("perfil");
    }
  };

  const misiones = Array.isArray(agente.misiones) ? agente.misiones : [];
  const modulos = Array.isArray(agente.modulosAcceso) ? agente.modulosAcceso : [];

  return (
    <div className="despensa-agente-perfil-layout">
      <div className="despensa-agente-perfil-main">
        {/* Barra superior de regreso */}
        <div className="despensa-agente-perfil-topbar">
          <button
            type="button"
            className="despensa-agente-perfil-back-btn"
            onClick={() => (onBack ? onBack() : onNavigate?.("inicio"))}
          >
            <ArrowLeft size={16} />
            <span>Volver</span>
          </button>
          <span className="despensa-agente-perfil-topbar-meta">
            <span>{agente.handle || `@${agente.nombreCorto.toLowerCase()}`}</span>
            <span aria-hidden="true">·</span>
            <span>
              {publicacionesAgente.length}{" "}
              {publicacionesAgente.length === 1 ? "publicación" : "publicaciones"}
            </span>
          </span>
        </div>

        {/* Tarjeta principal de perfil del agente */}
        <section className="despensa-agente-perfil-hero" aria-label={`Perfil de ${agente.nombreCorto}`}>
          <div
            className="despensa-agente-perfil-cover"
            style={{ background: agente.colorFondo }}
            aria-hidden="true"
          />

          <div className="despensa-agente-perfil-hero-body">
            <div className="despensa-agente-perfil-avatar-row">
              <div className="despensa-agente-perfil-avatar-frame">
                <EmpleadoAvatar
                  agente={agente}
                  size={84}
                  interactive
                  ringColor={agente.colorAcento}
                />
              </div>

              <div className="despensa-agente-perfil-actions">
                <button
                  type="button"
                  className={`despensa-agente-perfil-follow-btn${siguiendo ? " is-following" : ""}`}
                  onClick={toggleSeguir}
                  aria-pressed={siguiendo}
                >
                  {siguiendo ? <UserCheck size={15} /> : <UserPlus size={15} />}
                  <span>{siguiendo ? "Siguiendo" : "Seguir"}</span>
                </button>

                {onNavigate && (
                  <button
                    type="button"
                    className="despensa-agente-perfil-primary-btn"
                    onClick={abrirChatAgente}
                  >
                    {agente.tieneChat ? (
                      <>
                        <MessageCircle size={15} />
                        <span>Conversar</span>
                      </>
                    ) : (
                      <>
                        <span>Ver indicadores</span>
                        <ArrowRight size={15} />
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            <div className="despensa-agente-perfil-identity">
              <h2 className="despensa-tab-font despensa-agente-perfil-name">
                {agente.nombreCorto}
              </h2>
              <div className="despensa-agente-perfil-sub">
                <span>{agente.cargo}</span>
                <span aria-hidden="true">·</span>
                <span>{agente.handle || `@${agente.nombreCorto.toLowerCase()}`}</span>
              </div>
            </div>

            <p className="despensa-agente-perfil-bio">{agente.descripcion}</p>

            <div className="despensa-agente-perfil-stats">
              <span className="despensa-agente-perfil-stat">
                <strong className="despensa-mono">{publicacionesAgente.length}</strong>{" "}
                {publicacionesAgente.length === 1 ? "publicación activa" : "publicaciones activas"}
              </span>
              <span aria-hidden="true">·</span>
              <span className="despensa-agente-perfil-stat">
                <strong className="despensa-mono">{modulos.length}</strong>{" "}
                {modulos.length === 1 ? "módulo" : "módulos"}
              </span>
              {guardadasAgente > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="despensa-agente-perfil-stat">
                    <strong className="despensa-mono">{guardadasAgente}</strong>{" "}
                    {guardadasAgente === 1 ? "guardada" : "guardadas"}
                  </span>
                </>
              )}
            </div>

            {!siguiendo && (
              <div className="despensa-agente-perfil-muted-note">
                Dejaste de seguir a {agente.nombreCorto}. Sus publicaciones están silenciadas en el filtro general del Inicio, pero siempre puedes consultarlas aquí.
              </div>
            )}
          </div>
        </section>

        {/* Selector segmentado de pestañas del perfil */}
        <div
          className="despensa-perfil-segmented despensa-agente-perfil-tabs"
          role="tablist"
          aria-label={`Secciones del perfil de ${agente.nombreCorto}`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "publicaciones"}
            className={`despensa-tab-font despensa-perfil-seg-btn${
              subTab === "publicaciones" ? " is-active" : ""
            }`}
            onClick={() => setSubTab("publicaciones")}
          >
            Publicaciones
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "sobre"}
            className={`despensa-tab-font despensa-perfil-seg-btn${
              subTab === "sobre" ? " is-active" : ""
            }`}
            onClick={() => setSubTab("sobre")}
          >
            Sobre {agente.nombreCorto}
          </button>
        </div>

        {/* Pestaña: Publicaciones de este agente */}
        {subTab === "publicaciones" ? (
          <div className="despensa-feed-stream">
            {ocultasAgente > 0 && (
              <div className="despensa-feed-restored-bar">
                <span>
                  {ocultasAgente}{" "}
                  {ocultasAgente === 1
                    ? "publicación marcada como vista en Inicio"
                    : "publicaciones marcadas como vistas en Inicio"}
                </span>
                <button
                  type="button"
                  className="despensa-feed-restore-link"
                  onClick={restaurarDeEsteAgente}
                >
                  <RotateCcw size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 4 }} />
                  Restaurar en Inicio
                </button>
              </div>
            )}

            {publicacionesAgente.length === 0 ? (
              <div className="despensa-feed-empty">
                <div className="despensa-tab-font despensa-feed-empty-title">
                  {agente.nombreCorto} aún no tiene publicaciones activas
                </div>
                <p className="despensa-feed-empty-sub">
                  {agente.frecuenciaPublicacion}
                </p>
              </div>
            ) : (
              publicacionesAgente.map((post) => {
                const isSaved = saved.has(post.id);
                const isLiked = liked.has(post.id);
                const fueVista = dismissed.has(post.id);

                return (
                  <article key={post.id} className="despensa-feed-card">
                    <header className="despensa-feed-card-head">
                      <EmpleadoAvatar agente={agente} size={40} />
                      <div className="despensa-feed-author">
                        <div className="despensa-feed-author-name">{agente.nombreCorto}</div>
                        <div className="despensa-feed-meta">
                          <span>{post.tema}</span>
                          <span aria-hidden="true">·</span>
                          <span>{post.cadencia}</span>
                          {fueVista && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Vista en Inicio</span>
                            </>
                          )}
                        </div>
                      </div>
                      {fueVista && (
                        <span
                          className="despensa-agente-perfil-seen-mark"
                          title="Marcada como vista en el feed de Inicio"
                          aria-label="Marcada como vista"
                        >
                          <Check size={15} />
                        </span>
                      )}
                    </header>

                    <div className="despensa-feed-body">
                      <h3 className="despensa-tab-font despensa-feed-title">{post.titulo}</h3>
                      <p className="despensa-feed-copy">{post.cuerpo}</p>

                      {post.progreso && (
                        <div className="despensa-feed-progress-wrap">
                          <div className="despensa-feed-progress-track">
                            <div
                              className={`despensa-feed-progress-fill is-${post.progreso.tone || "sage"}`}
                              style={{ width: `${Math.max(3, Math.min(100, post.progreso.pct))}%` }}
                            />
                          </div>
                          <span className="despensa-mono despensa-feed-progress-caption">
                            {post.progreso.caption}
                          </span>
                        </div>
                      )}

                      {post.metricas && post.metricas.length > 0 && (
                        <div className="despensa-feed-metrics">
                          {post.metricas.map((m) => (
                            <div key={m.label} className="despensa-feed-metric">
                              <span className="despensa-feed-metric-label">{m.label}</span>
                              <span
                                className={`despensa-mono despensa-feed-metric-val is-${m.tone || "ink"}`}
                              >
                                {m.value}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {post.lista && post.lista.length > 0 && (
                        <ul className="despensa-feed-list">
                          {post.lista.map((item, idx) => (
                            <li key={`${item.texto}-${idx}`} className="despensa-feed-list-row">
                              <span className="despensa-feed-list-text">{item.texto}</span>
                              <span className="despensa-mono despensa-feed-list-detail">
                                {item.detalle}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <footer className="despensa-feed-footer">
                      <div className="despensa-feed-reactions">
                        <button
                          type="button"
                          className={`despensa-feed-icon-action${isLiked ? " is-active" : ""}`}
                          onClick={() => toggleLiked(post.id)}
                          aria-pressed={isLiked}
                        >
                          <ThumbsUp size={15} />
                          <span>Útil</span>
                        </button>
                        <button
                          type="button"
                          className={`despensa-feed-icon-action${isSaved ? " is-active" : ""}`}
                          onClick={() => toggleSaved(post.id)}
                          aria-pressed={isSaved}
                        >
                          <Bookmark size={15} />
                          <span>{isSaved ? "Guardada" : "Guardar"}</span>
                        </button>
                      </div>

                      {post.accion && onNavigate && (
                        <button
                          type="button"
                          className="despensa-feed-cta"
                          onClick={() => onNavigate(post.accion.tab, post.accion.opts)}
                        >
                          <span>{post.accion.label}</span>
                          <ArrowRight size={14} />
                        </button>
                      )}
                    </footer>
                  </article>
                );
              })
            )}
          </div>
        ) : (
          /* Pestaña: Sobre el agente */
          <div className="despensa-agente-perfil-about-stack">
            {misiones.length > 0 && (
              <section className="despensa-agente-perfil-card">
                <h3 className="despensa-tab-font despensa-agente-perfil-section-title">
                  En qué te ayuda
                </h3>
                <div className="despensa-agente-perfil-list">
                  {misiones.map((m) => {
                    const clickable = Boolean(onNavigate && (m.tab || agente.tieneChat));
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={!clickable}
                        className="despensa-agente-perfil-list-row"
                        onClick={() => {
                          if (!onNavigate) return;
                          if (m.tab) {
                            onNavigate(m.tab);
                          } else if (agente.tieneChat) {
                            onNavigate("agentes", { agenteId: agente.id });
                          }
                        }}
                      >
                        <div className="despensa-agente-perfil-list-copy">
                          <span className="despensa-agente-perfil-list-title">{m.titulo}</span>
                          <span className="despensa-agente-perfil-list-sub">{m.subtitulo}</span>
                        </div>
                        {clickable && <ArrowRight size={15} className="despensa-agente-perfil-row-arrow" />}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {modulos.length > 0 && (
              <section className="despensa-agente-perfil-card">
                <h3 className="despensa-tab-font despensa-agente-perfil-section-title">
                  Módulos que monitorea
                </h3>
                <div className="despensa-agente-perfil-list">
                  {modulos.map((mod) => (
                    <button
                      key={mod.tab}
                      type="button"
                      className="despensa-agente-perfil-list-row"
                      onClick={() => onNavigate?.(mod.tab)}
                    >
                      <div className="despensa-agente-perfil-list-copy">
                        <span className="despensa-agente-perfil-list-title">{mod.label}</span>
                        <span className="despensa-agente-perfil-list-sub">{mod.detalle}</span>
                      </div>
                      <ArrowRight size={15} className="despensa-agente-perfil-row-arrow" />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {agente.frecuenciaPublicacion && (
              <section className="despensa-agente-perfil-card">
                <h3 className="despensa-tab-font despensa-agente-perfil-section-title">
                  Cuándo publica en tu Inicio
                </h3>
                <p className="despensa-agente-perfil-cadence-copy">
                  {agente.frecuenciaPublicacion}
                </p>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Rail derecho en escritorio: Otros agentes y accesos */}
      <aside className="despensa-feed-rail" aria-label="Otros agentes">
        <div className="despensa-feed-rail-card">
          <div className="despensa-tab-font despensa-feed-rail-title">Otros agentes</div>
          <div className="despensa-feed-rail-list">
            {otrosAgentes.map((otro) => (
              <button
                key={otro.id}
                type="button"
                className="despensa-feed-rail-agent"
                onClick={() => {
                  setSubTab("publicaciones");
                  onSelectAgent?.(otro.id);
                }}
              >
                <EmpleadoAvatar agente={otro} size={36} />
                <div className="despensa-feed-rail-agent-info">
                  <span className="despensa-feed-rail-agent-name">{otro.nombreCorto}</span>
                  <span className="despensa-feed-rail-agent-role">{otro.cargo}</span>
                </div>
                <ArrowRight size={14} style={{ color: "var(--ink-soft)", flexShrink: 0 }} />
              </button>
            ))}
          </div>
        </div>

        {onNavigate && (
          <div className="despensa-feed-rail-card despensa-feed-rail-links">
            <button
              type="button"
              className="despensa-feed-rail-link"
              onClick={() => onNavigate("inicio")}
            >
              <span>Volver al feed de Inicio</span>
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              className="despensa-feed-rail-link"
              onClick={() => onNavigate("agentes", agente.tieneChat ? { agenteId: agente.id } : undefined)}
            >
              <span>Abrir centro de agentes</span>
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
