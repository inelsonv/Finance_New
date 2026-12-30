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
import { INFLUENCERS_LISTA, INFLUENCERS_PERFILES } from "../lib/influencersConfig";
import { EMPLEADOS_AGENTES } from "../lib/agentesConfig";
import { NEGOCIOS_LISTA, NEGOCIOS_PERFILES } from "../lib/negociosConfig";
import {
  FEED_DISMISSED_KEY,
  FEED_LIKED_KEY,
  FEED_MUTED_AGENTS_KEY,
  FEED_SAVED_KEY,
  generarPublicacionesAgentes,
  guardarSetLocal,
  leerSetLocal,
  obtenerFechaHoyClave,
} from "../lib/feedAgentesData";

function AuthorAvatar({ autor, esNegocio = false, size = 40 }) {
  const [imgError, setImgError] = useState(false);
  const src = esNegocio ? autor.fotoPerfil : autor.avatar;

  if (src && !imgError) {
    return (
      <img
        src={src}
        alt={autor.nombreCorto || autor.nombre}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`despensa-feed-avatar${esNegocio ? " is-business" : ""}`}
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
        background: autor.colorFondo,
        color: autor.colorAcento,
      }}
      aria-hidden="true"
    >
      {autor.iniciales}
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
  autor,
  esNegocio = false,
  isLiked,
  isSaved,
  onToggleLike,
  onToggleSave,
  onOpenAuthor,
  onRunCta,
  ctaLabel,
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

  const nombreAutor = autor.nombreCorto || autor.nombre;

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
                onOpenAuthor?.();
              }}
              aria-label={`Ver perfil de ${nombreAutor}`}
            >
              <AuthorAvatar autor={autor} esNegocio={esNegocio} size={36} />
            </button>
            <div className="despensa-feed-author">
              <div className="despensa-feed-author-line">
                <button
                  type="button"
                  className="despensa-feed-author-name-btn"
                  onClick={() => {
                    onClose();
                    onOpenAuthor?.();
                  }}
                >
                  {nombreAutor}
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
              agente={autor}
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

          {ctaLabel && onRunCta && (
            <button
              type="button"
              className="despensa-feed-cta"
              onClick={() => {
                onClose();
                onRunCta();
              }}
            >
              <span>{ctaLabel}</span>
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
  negocio,
  isLiked,
  isSaved,
  fueVista = false,
  canDismiss = true,
  onToggleLike,
  onToggleSave,
  onDismiss,
  onOpenProfile,
  onOpenBusinessProfile,
  onNavigate,
  showAuthorLinks = true,
}) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const esNegocio = Boolean(negocio || post.autorTipo === "negocio");
  const autor = negocio || agente || INFLUENCERS_PERFILES["valeria-cruz"];
  const nombreAutor = autor.nombreCorto || autor.nombre;
  const subtituloAutor = esNegocio ? autor.categoria : autor.cargo;

  const abrirPerfilAutor = () => {
    if (esNegocio) {
      onOpenBusinessProfile?.(autor.id);
    } else {
      onOpenProfile?.(autor.id);
    }
  };

  const puedeAbrirAutor = showAuthorLinks && (esNegocio ? Boolean(onOpenBusinessProfile) : Boolean(onOpenProfile));

  const ctaLabel = post.accionNegocio?.label || post.accion?.label || null;
  const ejecutarCta = post.accionNegocio && onOpenBusinessProfile
    ? () =>
        onOpenBusinessProfile(post.accionNegocio.negocioId || autor.id, {
          tabInicial: post.accionNegocio.tabInicial,
          abrirReserva: post.accionNegocio.abrirReserva,
        })
    : post.accion && onNavigate
      ? () => onNavigate(post.accion.tab, post.accion.opts)
      : null;

  const handleShare = async () => {
    const shareText = `${post.titulo}\n\n${post.cuerpo} — ${nombreAutor} (${subtituloAutor})`;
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
        {/* Cabecera estilo social: foto/avatar + nombre verificado + metadatos + cerrar */}
        <header className="despensa-feed-card-head">
          {puedeAbrirAutor ? (
            <button
              type="button"
              className="despensa-feed-avatar-btn"
              onClick={abrirPerfilAutor}
              aria-label={`Ver perfil de ${nombreAutor}`}
              title={`Ver perfil de ${nombreAutor}`}
            >
              <AuthorAvatar autor={autor} esNegocio={esNegocio} size={42} />
            </button>
          ) : (
            <AuthorAvatar autor={autor} esNegocio={esNegocio} size={42} />
          )}

          <div className="despensa-feed-author">
            <div className="despensa-feed-author-line">
              {puedeAbrirAutor ? (
                <button
                  type="button"
                  className="despensa-feed-author-name-btn"
                  onClick={abrirPerfilAutor}
                  title={`Ver perfil de ${nombreAutor}`}
                >
                  {nombreAutor}
                </button>
              ) : (
                <span className="despensa-feed-author-name">{nombreAutor}</span>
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
              aria-label={`Ocultar publicación de ${nombreAutor}`}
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
            agente={autor}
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
              title="Compartir o copiar publicación"
            >
              {copied ? <Check size={16} /> : <Share2 size={16} />}
              <span>{copied ? "Copiado" : "Compartir"}</span>
            </button>
          </div>

          {ctaLabel && ejecutarCta && (
            <button
              type="button"
              className="despensa-feed-cta"
              onClick={ejecutarCta}
            >
              <span>{ctaLabel}</span>
              <ArrowRight size={14} />
            </button>
          )}
        </footer>
      </article>

      {lightboxOpen && (
        <FeedPostLightbox
          post={post}
          autor={autor}
          esNegocio={esNegocio}
          isLiked={isLiked}
          isSaved={isSaved}
          onToggleLike={onToggleLike}
          onToggleSave={onToggleSave}
          onOpenAuthor={puedeAbrirAutor ? abrirPerfilAutor : undefined}
          onRunCta={ejecutarCta}
          ctaLabel={ctaLabel}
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
  onOpenBusinessProfile,
}) {
  const [dismissed, setDismissed] = useState(() => leerSetLocal(FEED_DISMISSED_KEY));
  const [saved, setSaved] = useState(() => leerSetLocal(FEED_SAVED_KEY));
  const [liked, setLiked] = useState(() => leerSetLocal(FEED_LIKED_KEY));
  const [mutedAgents] = useState(() => leerSetLocal(FEED_MUTED_AGENTS_KEY));
  const [fechaHoyClave, setFechaHoyClave] = useState(() => obtenerFechaHoyClave());

  useEffect(() => {
    const verificarCambioDia = () => {
      const siguiente = obtenerFechaHoyClave();
      setFechaHoyClave((prev) => (prev !== siguiente ? siguiente : prev));
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") verificarCambioDia();
    };
    window.addEventListener("focus", verificarCambioDia);
    document.addEventListener("visibilitychange", onVisibility);
    const intervalId = window.setInterval(verificarCambioDia, 60000);
    return () => {
      window.removeEventListener("focus", verificarCambioDia);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(intervalId);
    };
  }, []);

  const creadoresDisponibles = INFLUENCERS_LISTA;

  const publicaciones = useMemo(
    () =>
      generarPublicacionesAgentes({
        isOwner,
        diasHistorial: 3,
        fechaReferencia: fechaHoyClave,
      }),
    [isOwner, fechaHoyClave]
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
      if (p.autorTipo === "negocio") continue;
      map[p.agenteId] = (map[p.agenteId] || 0) + 1;
    }
    return map;
  }, [activas]);

  const visibles = useMemo(
    () =>
      activas.filter((p) => {
        const key =
          p.autorTipo === "negocio" ? `negocio:${p.negocioId}` : p.agenteId;
        return !mutedAgents.has(key);
      }),
    [activas, mutedAgents]
  );

  const cantidadOcultas = publicaciones.length - activas.length;

  const abrirPerfil = (agenteId) => {
    if (onOpenAgentProfile) {
      onOpenAgentProfile(agenteId);
    }
  };

  const abrirNegocio = (negocioId, opts) => {
    if (onOpenBusinessProfile) {
      onOpenBusinessProfile(negocioId, opts);
    }
  };

  return (
    <div className="despensa-feed-layout">
      {/* Columna principal: Feed editorial de extremo a extremo */}
      <div className="despensa-feed-main">
        {/* Lista de publicaciones */}
        {visibles.length === 0 ? (
          <div className="despensa-feed-empty">
            <div className="despensa-tab-font despensa-feed-empty-title">
              Estás al día con tu feed
            </div>
            <p className="despensa-feed-empty-sub">
              Ya revisaste todas las publicaciones recientes. Puedes volver a mostrarlas cuando quieras.
            </p>
            {cantidadOcultas > 0 && (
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
              const esNegocio = post.autorTipo === "negocio";
              const negocio = esNegocio
                ? NEGOCIOS_PERFILES[post.negocioId] || NEGOCIOS_PERFILES["el-nido"]
                : null;
              const agente = !esNegocio
                ? post.autorTipo === "agente"
                  ? EMPLEADOS_AGENTES[post.agenteId] || EMPLEADOS_AGENTES.abogado
                  : INFLUENCERS_PERFILES[post.influencerId || post.agenteId] ||
                    INFLUENCERS_PERFILES["valeria-cruz"]
                : null;
              return (
                <FeedPostCard
                  key={post.id}
                  post={post}
                  agente={agente}
                  negocio={negocio}
                  isLiked={liked.has(post.id)}
                  isSaved={saved.has(post.id)}
                  canDismiss
                  onToggleLike={() => toggleLiked(post.id)}
                  onToggleSave={() => toggleSaved(post.id)}
                  onDismiss={() => dismissPost(post.id)}
                  onOpenProfile={abrirPerfil}
                  onOpenBusinessProfile={abrirNegocio}
                  onNavigate={onNavigate}
                />
              );
            })}

            {cantidadOcultas > 0 && (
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

      {/* Rail lateral en escritorio: Negocios, Equipo de agentes y accesos */}
      <aside className="despensa-feed-rail" aria-label="Negocios y agentes">
        <div className="despensa-feed-rail-card">
          <div className="despensa-tab-font despensa-feed-rail-title">Negocios</div>
          <div className="despensa-feed-rail-list">
            {NEGOCIOS_LISTA.map((neg) => (
              <button
                key={neg.id}
                type="button"
                className="despensa-feed-rail-agent"
                onClick={() => abrirNegocio(neg.id)}
                title={`Ver perfil de ${neg.nombre}`}
              >
                <AuthorAvatar autor={neg} esNegocio size={36} />
                <div className="despensa-feed-rail-agent-info">
                  <span className="despensa-feed-rail-agent-name">{neg.nombre}</span>
                  <span className="despensa-feed-rail-agent-role">
                    {neg.categoria} · Reservas
                  </span>
                </div>
                <ArrowRight size={14} style={{ color: "var(--ink-soft)", flexShrink: 0 }} />
              </button>
            ))}
          </div>
        </div>

        {EMPLEADOS_AGENTES.abogado && (
          <div className="despensa-feed-rail-card">
            <div className="despensa-tab-font despensa-feed-rail-title">Tu Abogado IA (RD)</div>
            <div className="despensa-feed-rail-list">
              <button
                type="button"
                className="despensa-feed-rail-agent"
                onClick={() => abrirPerfil("abogado")}
                title="Ver perfil de Lic. Ricardo"
              >
                <AuthorAvatar autor={EMPLEADOS_AGENTES.abogado} size={36} />
                <div className="despensa-feed-rail-agent-info">
                  <span className="despensa-feed-rail-agent-name">
                    {EMPLEADOS_AGENTES.abogado.nombreCorto}
                  </span>
                  <span className="despensa-feed-rail-agent-role">
                    Leyes RD · DGII · Tránsito
                  </span>
                </div>
                <span className="despensa-mono despensa-feed-rail-count">
                  {conteoPorAgente.abogado || 0}
                </span>
              </button>
              {onNavigate && (
                <button
                  type="button"
                  className="despensa-feed-rail-link"
                  onClick={() => onNavigate("agentes", { agenteId: "abogado" })}
                >
                  <span>Consultar con Lic. Ricardo</span>
                  <ArrowRight size={14} />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="despensa-feed-rail-card">
          <div className="despensa-tab-font despensa-feed-rail-title">Creadores</div>
          <div className="despensa-feed-rail-list">
            {creadoresDisponibles.map((creador) => {
              const count = conteoPorAgente[creador.id] || 0;
              return (
                <button
                  key={creador.id}
                  type="button"
                  className="despensa-feed-rail-agent"
                  onClick={() => abrirPerfil(creador.id)}
                  title={`Ver perfil de ${creador.nombre}`}
                >
                  <AuthorAvatar autor={creador} size={36} />
                  <div className="despensa-feed-rail-agent-info">
                    <span className="despensa-feed-rail-agent-name">{creador.nombre}</span>
                    <span className="despensa-feed-rail-agent-role">{creador.cargo}</span>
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
              <span>Mis asistentes privados</span>
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
