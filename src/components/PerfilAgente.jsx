import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  MessageCircle,
  RotateCcw,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { EMPLEADOS_AGENTES } from "../lib/agentesConfig";
import { INFLUENCERS_LISTA, INFLUENCERS_PERFILES } from "../lib/influencersConfig";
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
import EmpleadoAvatar from "./EmpleadoAvatar.jsx";
import { FeedPostCard } from "./FeedAgentes.jsx";

function CreadorPortrait({ creador, size = 84 }) {
  const [imgError, setImgError] = useState(false);

  if (creador.avatar && !imgError) {
    return (
      <img
        src={creador.avatar}
        alt={creador.nombre}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          objectFit: "cover",
          objectPosition: "center 20%",
          display: "block",
          border: "3px solid var(--card)",
          background: "var(--paper)",
        }}
      />
    );
  }

  return (
    <span
      className="despensa-feed-avatar-fallback"
      style={{
        width: size,
        height: size,
        background: creador.colorFondo,
        color: creador.colorAcento,
        fontSize: Math.round(size * 0.34),
      }}
      aria-hidden="true"
    >
      {creador.iniciales}
    </span>
  );
}

export default function PerfilAgente({
  agenteId = "valeria-cruz",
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

  // Resuelve primero en los creadores/influencers públicos y solo como respaldo en asistentes internos
  const esInfluencer = Boolean(INFLUENCERS_PERFILES[agenteId]);
  const agente = esInfluencer
    ? INFLUENCERS_PERFILES[agenteId]
    : agenteId === "compras" && !isOwner
      ? INFLUENCERS_PERFILES["valeria-cruz"]
      : EMPLEADOS_AGENTES[agenteId] || INFLUENCERS_PERFILES["valeria-cruz"];

  const esCreadorPublico = agente.tipo === "influencer";

  const otrosPerfiles = useMemo(() => {
    if (esCreadorPublico) {
      return INFLUENCERS_LISTA.filter((c) => c.id !== agente.id);
    }
    const lista = [
      EMPLEADOS_AGENTES["asistente-personal"],
      EMPLEADOS_AGENTES.abogado,
      EMPLEADOS_AGENTES.financiero,
    ];
    if (isOwner) lista.push(EMPLEADOS_AGENTES.compras);
    return lista.filter((a) => a.id !== agente.id);
  }, [esCreadorPublico, isOwner, agente.id]);

  const todasPublicaciones = useMemo(
    () =>
      generarPublicacionesAgentes({
        isOwner,
        diasHistorial: 7,
        fechaReferencia: fechaHoyClave,
      }),
    [isOwner, fechaHoyClave]
  );

  const publicacionesPerfil = useMemo(
    () =>
      todasPublicaciones.filter(
        (p) => (p.influencerId || p.agenteId) === agente.id
      ),
    [todasPublicaciones, agente.id]
  );

  const guardadasPerfil = useMemo(
    () => publicacionesPerfil.filter((p) => saved.has(p.id)).length,
    [publicacionesPerfil, saved]
  );

  const ocultasPerfil = useMemo(
    () => publicacionesPerfil.filter((p) => dismissed.has(p.id)).length,
    [publicacionesPerfil, dismissed]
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

  const restaurarDeEstePerfil = () => {
    setDismissed((prev) => {
      const next = new Set(prev);
      for (const p of publicacionesPerfil) {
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
  const temas = Array.isArray(agente.temas) ? agente.temas : [];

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
              {publicacionesPerfil.length}{" "}
              {publicacionesPerfil.length === 1 ? "publicación" : "publicaciones"}
            </span>
          </span>
        </div>

        {/* Tarjeta principal de perfil */}
        <section className="despensa-agente-perfil-hero" aria-label={`Perfil de ${agente.nombreCorto}`}>
          <div
            className="despensa-agente-perfil-cover"
            style={{ background: agente.colorFondo }}
            aria-hidden="true"
          />

          <div className="despensa-agente-perfil-hero-body">
            <div className="despensa-agente-perfil-avatar-row">
              <div className="despensa-agente-perfil-avatar-frame">
                {esCreadorPublico ? (
                  <CreadorPortrait creador={agente} size={84} />
                ) : (
                  <EmpleadoAvatar
                    agente={agente}
                    size={84}
                    interactive
                    ringColor={agente.colorAcento}
                  />
                )}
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

                {!esCreadorPublico && onNavigate && (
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
              <h2
                className="despensa-tab-font despensa-agente-perfil-name"
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <span>{agente.nombreCorto}</span>
                {esCreadorPublico && (
                  <BadgeCheck
                    size={18}
                    className="despensa-feed-verified-icon"
                    aria-label="Creador verificado"
                  />
                )}
              </h2>
              <div className="despensa-agente-perfil-sub">
                <span>{agente.cargo}</span>
                <span aria-hidden="true">·</span>
                <span>{agente.handle || `@${agente.nombreCorto.toLowerCase()}`}</span>
              </div>
            </div>

            <p className="despensa-agente-perfil-bio">{agente.descripcion}</p>

            <div className="despensa-agente-perfil-stats">
              {esCreadorPublico && agente.seguidores && (
                <>
                  <span className="despensa-agente-perfil-stat">
                    <strong className="despensa-mono">{agente.seguidores}</strong> seguidores
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="despensa-agente-perfil-stat">
                <strong className="despensa-mono">{publicacionesPerfil.length}</strong>{" "}
                {publicacionesPerfil.length === 1 ? "publicación" : "publicaciones"}
              </span>
              {!esCreadorPublico && modulos.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="despensa-agente-perfil-stat">
                    <strong className="despensa-mono">{modulos.length}</strong>{" "}
                    {modulos.length === 1 ? "módulo" : "módulos"}
                  </span>
                </>
              )}
              {guardadasPerfil > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="despensa-agente-perfil-stat">
                    <strong className="despensa-mono">{guardadasPerfil}</strong>{" "}
                    {guardadasPerfil === 1 ? "guardada" : "guardadas"}
                  </span>
                </>
              )}
            </div>

            {!siguiendo && (
              <div className="despensa-agente-perfil-muted-note">
                Dejaste de seguir a {agente.nombreCorto}. Sus publicaciones están silenciadas en el Inicio, pero siempre puedes consultarlas aquí.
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
            Sobre {agente.nombreCorto.split(" ")[0]}
          </button>
        </div>

        {/* Pestaña: Publicaciones */}
        {subTab === "publicaciones" ? (
          <div className="despensa-feed-stream">
            {ocultasPerfil > 0 && (
              <div className="despensa-feed-restored-bar">
                <span>
                  {ocultasPerfil}{" "}
                  {ocultasPerfil === 1
                    ? "publicación oculta en Inicio"
                    : "publicaciones ocultas en Inicio"}
                </span>
                <button
                  type="button"
                  className="despensa-feed-restore-link"
                  onClick={restaurarDeEstePerfil}
                >
                  <RotateCcw size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 4 }} />
                  Restaurar en Inicio
                </button>
              </div>
            )}

            {publicacionesPerfil.length === 0 ? (
              <div className="despensa-feed-empty">
                <div className="despensa-tab-font despensa-feed-empty-title">
                  {agente.nombreCorto} aún no tiene publicaciones activas
                </div>
                <p className="despensa-feed-empty-sub">
                  {agente.frecuenciaPublicacion}
                </p>
              </div>
            ) : (
              publicacionesPerfil.map((post) => (
                <FeedPostCard
                  key={post.id}
                  post={post}
                  agente={agente}
                  isLiked={liked.has(post.id)}
                  isSaved={saved.has(post.id)}
                  fueVista={dismissed.has(post.id)}
                  canDismiss={false}
                  showAuthorLinks={false}
                  onToggleLike={() => toggleLiked(post.id)}
                  onToggleSave={() => toggleSaved(post.id)}
                  onNavigate={onNavigate}
                />
              ))
            )}
          </div>
        ) : esCreadorPublico ? (
          /* Pestaña: Sobre el creador/influencer público */
          <div className="despensa-agente-perfil-about-stack">
            {temas.length > 0 && (
              <section className="despensa-agente-perfil-card">
                <h3 className="despensa-tab-font despensa-agente-perfil-section-title">
                  Temas que comparte
                </h3>
                <div className="despensa-agente-perfil-list">
                  {temas.map((t) => (
                    <div key={t.titulo} className="despensa-agente-perfil-list-row" style={{ cursor: "default" }}>
                      <div className="despensa-agente-perfil-list-copy">
                        <span className="despensa-agente-perfil-list-title">{t.titulo}</span>
                        <span className="despensa-agente-perfil-list-sub">{t.detalle}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {agente.frecuenciaPublicacion && (
              <section className="despensa-agente-perfil-card">
                <h3 className="despensa-tab-font despensa-agente-perfil-section-title">
                  Contenido público y privacidad
                </h3>
                <p className="despensa-agente-perfil-cadence-copy">
                  {agente.frecuenciaPublicacion}
                </p>
                <p
                  className="despensa-agente-perfil-cadence-copy"
                  style={{ marginTop: 10, fontSize: 12.5 }}
                >
                  Perfil público de contenido general. No accede a tus saldos, movimientos ni envía alertas privadas; tus recordatorios personales los gestionan tus asistentes privados.
                </p>
              </section>
            )}
          </div>
        ) : (
          /* Pestaña: Sobre el asistente privado */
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
          </div>
        )}
      </div>

      {/* Rail derecho en escritorio */}
      <aside
        className="despensa-feed-rail"
        aria-label={esCreadorPublico ? "Otros creadores" : "Otros asistentes"}
      >
        <div className="despensa-feed-rail-card">
          <div className="despensa-tab-font despensa-feed-rail-title">
            {esCreadorPublico ? "Otros creadores" : "Otros asistentes"}
          </div>
          <div className="despensa-feed-rail-list">
            {otrosPerfiles.map((otro) => (
              <button
                key={otro.id}
                type="button"
                className="despensa-feed-rail-agent"
                onClick={() => {
                  setSubTab("publicaciones");
                  onSelectAgent?.(otro.id);
                }}
              >
                {esCreadorPublico ? (
                  <CreadorPortrait creador={otro} size={36} />
                ) : (
                  <EmpleadoAvatar agente={otro} size={36} />
                )}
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
