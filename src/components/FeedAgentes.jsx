import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  Check,
  RotateCcw,
  ThumbsUp,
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

function AgentAvatar({ agente, size = 40 }) {
  const [imgError, setImgError] = useState(false);

  if (agente.avatar && !imgError) {
    return (
      <img
        src={agente.avatar}
        alt={agente.nombreCorto}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className="despensa-feed-avatar"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <span
      className="despensa-feed-avatar-fallback"
      style={{
        width: size,
        height: size,
        background: agente.colorFondo,
        color: agente.colorAcento,
      }}
      aria-hidden="true"
    >
      {agente.iniciales}
    </span>
  );
}

export default function FeedAgentes({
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
  onNavigate,
  onOpenAgentProfile,
}) {
  const [filtroAgente, setFiltroAgente] = useState("todos");
  const [dismissed, setDismissed] = useState(() => leerSetLocal(FEED_DISMISSED_KEY));
  const [saved, setSaved] = useState(() => leerSetLocal(FEED_SAVED_KEY));
  const [liked, setLiked] = useState(() => leerSetLocal(FEED_LIKED_KEY));
  const [mutedAgents] = useState(() => leerSetLocal(FEED_MUTED_AGENTS_KEY));

  const agentesDisponibles = useMemo(() => {
    const lista = [
      EMPLEADOS_AGENTES["asistente-personal"],
      EMPLEADOS_AGENTES.financiero,
    ];
    if (isOwner) lista.push(EMPLEADOS_AGENTES.compras);
    return lista;
  }, [isOwner]);

  const publicaciones = useMemo(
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

  const dismissPost = (id) => {
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(id);
      guardarSetLocal(FEED_DISMISSED_KEY, next);
      return next;
    });
  };

  const restaurarVistas = () => {
    const vacio = new Set();
    setDismissed(vacio);
    guardarSetLocal(FEED_DISMISSED_KEY, vacio);
  };

  const activas = useMemo(
    () => publicaciones.filter((p) => !dismissed.has(p.id)),
    [publicaciones, dismissed]
  );

  const conteoPorAgente = useMemo(() => {
    const map = {};
    for (const p of activas) {
      map[p.agenteId] = (map[p.agenteId] || 0) + 1;
    }
    return map;
  }, [activas]);

  const visibles = useMemo(() => {
    if (filtroAgente === "guardados") {
      return publicaciones.filter((p) => saved.has(p.id));
    }
    if (filtroAgente === "todos") {
      return activas.filter((p) => !mutedAgents.has(p.agenteId));
    }
    return activas.filter((p) => p.agenteId === filtroAgente);
  }, [activas, publicaciones, filtroAgente, saved, mutedAgents]);

  const cantidadOcultas = publicaciones.length - activas.length;

  const abrirPerfil = (agenteId) => {
    if (onOpenAgentProfile) {
      onOpenAgentProfile(agenteId);
    }
  };

  return (
    <div className="despensa-feed-layout">
      {/* Columna principal: Feed de publicaciones */}
      <div className="despensa-feed-main">
        {/* Filtros interactivos por agente */}
        <div className="despensa-feed-filters" role="tablist" aria-label="Filtrar publicaciones por agente">
          <button
            type="button"
            role="tab"
            aria-selected={filtroAgente === "todos"}
            className={`despensa-feed-filter-btn${filtroAgente === "todos" ? " is-active" : ""}`}
            onClick={() => setFiltroAgente("todos")}
          >
            Todos
          </button>

          {agentesDisponibles.map((ag) => (
            <button
              key={ag.id}
              type="button"
              role="tab"
              aria-selected={filtroAgente === ag.id}
              className={`despensa-feed-filter-btn${filtroAgente === ag.id ? " is-active" : ""}`}
              onClick={() => setFiltroAgente(ag.id)}
            >
              <AgentAvatar agente={ag} size={20} />
              <span>{ag.nombreCorto}</span>
            </button>
          ))}

          {saved.size > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={filtroAgente === "guardados"}
              className={`despensa-feed-filter-btn${filtroAgente === "guardados" ? " is-active" : ""}`}
              onClick={() => setFiltroAgente("guardados")}
            >
              <Bookmark size={14} />
              <span>Guardados</span>
            </button>
          )}
        </div>

        {/* Lista de publicaciones */}
        {visibles.length === 0 ? (
          <div className="despensa-feed-empty">
            <div className="despensa-tab-font despensa-feed-empty-title">
              {filtroAgente === "guardados"
                ? "Aún no tienes publicaciones guardadas"
                : "Estás al día con tus agentes"}
            </div>
            <p className="despensa-feed-empty-sub">
              {filtroAgente === "guardados"
                ? "Usa el ícono de marcador en cualquier publicación para consultarla después."
                : "Ya revisaste todas las novedades de este filtro. Cuando ocurra un nuevo movimiento o fecha clave, aparecerá aquí."}
            </p>
            {cantidadOcultas > 0 && filtroAgente !== "guardados" && (
              <button
                type="button"
                className="despensa-feed-restore-btn"
                onClick={restaurarVistas}
              >
                <RotateCcw size={14} />
                <span>Volver a mostrar ({cantidadOcultas})</span>
              </button>
            )}
          </div>
        ) : (
          <div className="despensa-feed-stream">
            {visibles.map((post) => {
              const agente =
                EMPLEADOS_AGENTES[post.agenteId] || EMPLEADOS_AGENTES["asistente-personal"];
              const isSaved = saved.has(post.id);
              const isLiked = liked.has(post.id);

              return (
                <article key={post.id} className="despensa-feed-card">
                  {/* Cabecera del autor (clic en foto o nombre abre perfil del agente) */}
                  <header className="despensa-feed-card-head">
                    <button
                      type="button"
                      className="despensa-feed-avatar-btn"
                      onClick={() => abrirPerfil(agente.id)}
                      aria-label={`Ver perfil de ${agente.nombreCorto}`}
                      title={`Ver perfil de ${agente.nombreCorto}`}
                    >
                      <AgentAvatar agente={agente} size={40} />
                    </button>

                    <div className="despensa-feed-author">
                      <button
                        type="button"
                        className="despensa-feed-author-name-btn"
                        onClick={() => abrirPerfil(agente.id)}
                        title={`Ver perfil de ${agente.nombreCorto}`}
                      >
                        {agente.nombreCorto}
                      </button>
                      <div className="despensa-feed-meta">
                        <span>{agente.cargo}</span>
                        <span aria-hidden="true">·</span>
                        <span>{post.tema}</span>
                        <span aria-hidden="true">·</span>
                        <span>{post.cadencia}</span>
                      </div>
                    </div>

                    {filtroAgente !== "guardados" && (
                      <button
                        type="button"
                        className="despensa-feed-dismiss-btn"
                        onClick={() => dismissPost(post.id)}
                        title="Marcar como vista"
                        aria-label={`Marcar publicación de ${agente.nombreCorto} como vista`}
                      >
                        <Check size={16} />
                      </button>
                    )}
                  </header>

                  {/* Contenido */}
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

                  {/* Pie de interacciones y acción */}
                  <footer className="despensa-feed-footer">
                    <div className="despensa-feed-reactions">
                      <button
                        type="button"
                        className={`despensa-feed-icon-action${isLiked ? " is-active" : ""}`}
                        onClick={() => toggleLiked(post.id)}
                        aria-pressed={isLiked}
                        title="Me resulta útil"
                      >
                        <ThumbsUp size={15} />
                        <span>Útil</span>
                      </button>
                      <button
                        type="button"
                        className={`despensa-feed-icon-action${isSaved ? " is-active" : ""}`}
                        onClick={() => toggleSaved(post.id)}
                        aria-pressed={isSaved}
                        title={isSaved ? "Quitar de guardados" : "Guardar publicación"}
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
            })}

            {cantidadOcultas > 0 && filtroAgente !== "guardados" && (
              <div className="despensa-feed-restored-bar">
                <span>
                  {cantidadOcultas}{" "}
                  {cantidadOcultas === 1
                    ? "publicación marcada como vista"
                    : "publicaciones marcadas como vistas"}
                </span>
                <button
                  type="button"
                  className="despensa-feed-restore-link"
                  onClick={restaurarVistas}
                >
                  Restaurar
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Rail lateral en escritorio: Equipo de agentes y accesos */}
      <aside className="despensa-feed-rail" aria-label="Equipo de agentes">
        <div className="despensa-feed-rail-card">
          <div className="despensa-tab-font despensa-feed-rail-title">Tus agentes</div>
          <div className="despensa-feed-rail-list">
            {agentesDisponibles.map((ag) => {
              const count = conteoPorAgente[ag.id] || 0;
              return (
                <button
                  key={ag.id}
                  type="button"
                  className="despensa-feed-rail-agent"
                  onClick={() => abrirPerfil(ag.id)}
                  title={`Ver perfil de ${ag.nombreCorto}`}
                >
                  <AgentAvatar agente={ag} size={36} />
                  <div className="despensa-feed-rail-agent-info">
                    <span className="despensa-feed-rail-agent-name">{ag.nombreCorto}</span>
                    <span className="despensa-feed-rail-agent-role">{ag.cargo}</span>
                  </div>
                  <span className="despensa-mono despensa-feed-rail-count">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {onNavigate && (
          <div className="despensa-feed-rail-card despensa-feed-rail-links">
            <button
              type="button"
              className="despensa-feed-rail-link"
              onClick={() => onNavigate("perfil")}
            >
              <span>Indicadores en mi perfil</span>
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              className="despensa-feed-rail-link"
              onClick={() => onNavigate("agentes")}
            >
              <span>Gestionar agentes</span>
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
