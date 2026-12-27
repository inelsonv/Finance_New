import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  BadgeCheck,
  Bookmark,
  Check,
  RotateCcw,
  Share2,
  ThumbsUp,
  X,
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

export function FeedPostMedia({ src, alt, tema, agente, onOpen, fullAspect = false }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`despensa-feed-media-fallback${fullAspect ? " is-full" : ""}`}
        style={{ background: agente?.colorFondo || "var(--line-soft)" }}
      >
        <span className="despensa-tab-font" style={{ color: agente?.colorAcento || "var(--ink)" }}>
          {tema || agente?.cargo || "Editorial"}
        </span>
      </div>
    );
  }

  const content = (
    <img
      src={src}
      alt={alt || tema || "Imagen editorial de la publicación"}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="despensa-feed-media-img"
    />
  );

  if (onOpen) {
    return (
      <button
        type="button"
        className={`despensa-feed-media despensa-feed-media--interactive${fullAspect ? " is-full" : ""}`}
        onClick={onOpen}
        aria-label={`Ampliar publicación: ${alt || tema || "Ver detalle"}`}
      >
        {content}
      </button>
    );
  }

  return (
    <figure className={`despensa-feed-media${fullAspect ? " is-full" : ""}`}>
      {content}
    </figure>
  );
}

function FeedPostLightbox({
  post,
  agente,
  isLiked,
  isSaved,
  onToggleLike,
  onToggleSave,
  onOpenProfile,
  onNavigate,
  onClose,
}) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="despensa-feed-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={post.titulo}
      onClick={onClose}
    >
      <div
        className="despensa-feed-lightbox-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="despensa-feed-lightbox-head">
          <div className="despensa-feed-lightbox-author">
            <button
              type="button"
              className="despensa-feed-avatar-btn"
              onClick={() => {
                onClose();
                onOpenProfile?.(agente.id);
              }}
              aria-label={`Ver perfil de ${agente.nombreCorto}`}
            >
              <AgentAvatar agente={agente} size={36} />
            </button>
            <div className="despensa-feed-author">
              <div className="despensa-feed-author-line">
                <button
                  type="button"
                  className="despensa-feed-author-name-btn"
                  onClick={() => {
                    onClose();
                    onOpenProfile?.(agente.id);
                  }}
                >
                  {agente.nombreCorto}
                </button>
                <BadgeCheck size={15} className="despensa-feed-verified-icon" aria-hidden="true" />
              </div>
              <div className="despensa-feed-meta">
                <span>{post.tema}</span>
                <span aria-hidden="true">·</span>
                <span>{post.cadencia}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="despensa-feed-dismiss-btn"
            onClick={onClose}
            aria-label="Cerrar vista ampliada"
            title="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="despensa-feed-lightbox-scroll">
          {post.imagen && (
            <FeedPostMedia
              src={post.imagen}
              alt={post.imagenAlt}
              tema={post.tema}
              agente={agente}
              fullAspect
            />
          )}

          <div className="despensa-feed-lightbox-body">
            <h3 className="despensa-tab-font despensa-feed-lightbox-title">{post.titulo}</h3>
            <p className="despensa-feed-lightbox-copy">{post.cuerpo}</p>

            {post.lista && post.lista.length > 0 && (
              <ul className="despensa-feed-list despensa-feed-list--padded">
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
        </div>

        <footer className="despensa-feed-footer despensa-feed-lightbox-footer">
          <div className="despensa-feed-reactions">
            <button
              type="button"
              className={`despensa-feed-icon-action${isLiked ? " is-active" : ""}`}
              onClick={onToggleLike}
              aria-pressed={isLiked}
            >
              <ThumbsUp size={16} fill={isLiked ? "currentColor" : "none"} />
              <span>Útil</span>
            </button>
            <button
              type="button"
              className={`despensa-feed-icon-action${isSaved ? " is-active" : ""}`}
              onClick={onToggleSave}
              aria-pressed={isSaved}
            >
              <Bookmark size={16} fill={isSaved ? "currentColor" : "none"} />
              <span>{isSaved ? "Guardada" : "Guardar"}</span>
            </button>
          </div>

          {post.accion && onNavigate && (
            <button
              type="button"
              className="despensa-feed-cta"
              onClick={() => {
                onClose();
                onNavigate(post.accion.tab, post.accion.opts);
              }}
            >
              <span>{post.accion.label}</span>
              <ArrowRight size={14} />
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body
  );
}

export function FeedPostCard({
  post,
  agente,
  isLiked,
  isSaved,
  fueVista = false,
  canDismiss = true,
  onToggleLike,
  onToggleSave,
  onDismiss,
  onOpenProfile,
  onNavigate,
  showAuthorLinks = true,
}) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const handleShare = async () => {
    const shareText = `${post.titulo}\n\n${post.cuerpo} — ${agente.nombreCorto} (${agente.cargo})`;
    try {
      if (navigator.share) {
        await navigator.share({ title: post.titulo, text: shareText });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      // Cancelado por el usuario o portapapeles no disponible
    }
  };

  return (
    <>
      <article className="despensa-feed-card">
        {/* Cabecera estilo social: avatar + nombre verificado + metadatos + cerrar */}
        <header className="despensa-feed-card-head">
          {showAuthorLinks && onOpenProfile ? (
            <button
              type="button"
              className="despensa-feed-avatar-btn"
              onClick={() => onOpenProfile(agente.id)}
              aria-label={`Ver perfil de ${agente.nombreCorto}`}
              title={`Ver perfil de ${agente.nombreCorto}`}
            >
              <AgentAvatar agente={agente} size={42} />
            </button>
          ) : (
            <AgentAvatar agente={agente} size={42} />
          )}

          <div className="despensa-feed-author">
            <div className="despensa-feed-author-line">
              {showAuthorLinks && onOpenProfile ? (
                <button
                  type="button"
                  className="despensa-feed-author-name-btn"
                  onClick={() => onOpenProfile(agente.id)}
                  title={`Ver perfil de ${agente.nombreCorto}`}
                >
                  {agente.nombreCorto}
                </button>
              ) : (
                <span className="despensa-feed-author-name">{agente.nombreCorto}</span>
              )}
              <BadgeCheck size={15} className="despensa-feed-verified-icon" aria-hidden="true" />
            </div>

            <div className="despensa-feed-meta">
              <span>{post.tema}</span>
              <span aria-hidden="true">·</span>
              <span>{post.cadencia}</span>
              {fueVista && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Vista</span>
                </>
              )}
            </div>
          </div>

          {canDismiss && onDismiss ? (
            <button
              type="button"
              className="despensa-feed-dismiss-btn"
              onClick={onDismiss}
              title="Ocultar publicación"
              aria-label={`Ocultar publicación de ${agente.nombreCorto}`}
            >
              <X size={18} />
            </button>
          ) : fueVista ? (
            <span
              className="despensa-agente-perfil-seen-mark"
              title="Ocultada en el feed de Inicio"
              aria-label="Ocultada en Inicio"
            >
              <Check size={15} />
            </span>
          ) : null}
        </header>

        {/* Texto compacto estilo feed social con Ver más / Ver menos */}
        <div className="despensa-feed-caption">
          <h3 className="despensa-tab-font despensa-feed-title">{post.titulo}</h3>

          {!expanded ? (
            <div className="despensa-feed-copy-preview">
              <p className="despensa-feed-copy is-clamped">{post.cuerpo}</p>
              <button
                type="button"
                className="despensa-feed-see-more-btn"
                onClick={() => setExpanded(true)}
              >
                Ver más
              </button>
            </div>
          ) : (
            <div className="despensa-feed-copy-expanded">
              <p className="despensa-feed-copy">{post.cuerpo}</p>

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

              <button
                type="button"
                className="despensa-feed-see-more-btn"
                onClick={() => setExpanded(false)}
              >
                Ver menos
              </button>
            </div>
          )}
        </div>

        {/* Fotografía editorial de extremo a extremo (100% ancho sin márgenes) */}
        {post.imagen && (
          <FeedPostMedia
            src={post.imagen}
            alt={post.imagenAlt}
            tema={post.tema}
            agente={agente}
            onOpen={() => setLightboxOpen(true)}
          />
        )}

        {/* Barra inferior limpia de reacciones y acción */}
        <footer className="despensa-feed-footer">
          <div className="despensa-feed-reactions">
            <button
              type="button"
              className={`despensa-feed-icon-action${isLiked ? " is-active" : ""}`}
              onClick={onToggleLike}
              aria-pressed={isLiked}
              title="Me resulta útil"
            >
              <ThumbsUp size={17} fill={isLiked ? "currentColor" : "none"} />
              <span>Útil</span>
            </button>

            <button
              type="button"
              className={`despensa-feed-icon-action${isSaved ? " is-active" : ""}`}
              onClick={onToggleSave}
              aria-pressed={isSaved}
              title={isSaved ? "Quitar de guardados" : "Guardar publicación"}
            >
              <Bookmark size={17} fill={isSaved ? "currentColor" : "none"} />
              <span>{isSaved ? "Guardada" : "Guardar"}</span>
            </button>

            <button
              type="button"
              className={`despensa-feed-icon-action${copied ? " is-active" : ""}`}
              onClick={handleShare}
              title="Compartir o copiar consejo"
            >
              {copied ? <Check size={16} /> : <Share2 size={16} />}
              <span>{copied ? "Copiado" : "Compartir"}</span>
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

      {lightboxOpen && (
        <FeedPostLightbox
          post={post}
          agente={agente}
          isLiked={isLiked}
          isSaved={isSaved}
          onToggleLike={onToggleLike}
          onToggleSave={onToggleSave}
          onOpenProfile={onOpenProfile}
          onNavigate={onNavigate}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </>
  );
}

export default function FeedAgentes({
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
      EMPLEADOS_AGENTES.financiero,
      EMPLEADOS_AGENTES["asistente-personal"],
    ];
    if (isOwner) lista.push(EMPLEADOS_AGENTES.compras);
    return lista;
  }, [isOwner]);

  const publicaciones = useMemo(
    () => generarPublicacionesAgentes({ isOwner }),
    [isOwner]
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
      {/* Columna principal: Feed editorial de extremo a extremo */}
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
                : "Ya revisaste todas las publicaciones de este filtro. Puedes volver a mostrarlas cuando quieras."}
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
              return (
                <FeedPostCard
                  key={post.id}
                  post={post}
                  agente={agente}
                  isLiked={liked.has(post.id)}
                  isSaved={saved.has(post.id)}
                  canDismiss={filtroAgente !== "guardados"}
                  onToggleLike={() => toggleLiked(post.id)}
                  onToggleSave={() => toggleSaved(post.id)}
                  onDismiss={() => dismissPost(post.id)}
                  onOpenProfile={abrirPerfil}
                  onNavigate={onNavigate}
                />
              );
            })}

            {cantidadOcultas > 0 && filtroAgente !== "guardados" && (
              <div className="despensa-feed-restored-bar">
                <span>
                  {cantidadOcultas}{" "}
                  {cantidadOcultas === 1
                    ? "publicación oculta"
                    : "publicaciones ocultas"}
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
