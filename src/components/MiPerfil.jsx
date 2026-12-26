import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Pencil,
  ChevronRight,
  Heart,
  Palette,
  Bell,
  Settings,
  Users,
  Smartphone,
  RotateCw,
  LogOut,
  X,
  Check,
  ShieldCheck,
  PiggyBank,
  TrendingDown,
  Trophy,
} from "lucide-react";
import { confirm } from "../lib/confirm";
import {
  watchPerfilPersonal,
  savePerfilPersonal,
  watchUsuariosRegistrados,
  watchPushNotifConfig,
} from "../lib/db";
import { getThemeById } from "../lib/themes";
import ThemeSelector from "./ThemeSelector.jsx";
import ModalPlanesSuscripcion from "./ModalPlanesSuscripcion.jsx";
import { SkeletonList } from "./Skeleton.jsx";
import { forzarActualizacionApp } from "../lib/actualizarApp";
import PerfilIndicadoresFinancieros from "./PerfilIndicadoresFinancieros.jsx";
import avatarUsuario from "../assets/images/avatar_usuario_1798276901798.jpg";

const APP_URL =
  typeof window !== "undefined"
    ? `${window.location.origin}${import.meta.env.BASE_URL}`
    : "https://inelsonv.github.io/Finance_New/";

function calcularEdad(fechaNac) {
  if (!fechaNac) return null;
  const [y, m, d] = fechaNac.split("-").map(Number);
  if (!y || !m || !d) return null;
  const hoy = new Date();
  let edad = hoy.getFullYear() - y;
  const mm = hoy.getMonth() + 1;
  if (mm < m || (mm === m && hoy.getDate() < d)) edad -= 1;
  return edad >= 0 && edad < 130 ? edad : null;
}

export default function MiPerfil({
  user,
  isOwner,
  onSignOut,
  onNavigate,
  synced,
  ahorroActivo,
  estrategiaDeudas,
  theme,
  onSelectTheme,
  planActual,
  puntos = 0,
  prestamos = [],
  tarjetas = [],
  fuentesIngreso = [],
  movimientos = [],
  cuentas = [],
  presupuesto = null,
  tipoCambio = null,
}) {
  const [perfilPersonal, setPerfilPersonal] = useState(null);
  const [pushActivo, setPushActivo] = useState(true);
  const [showEditar, setShowEditar] = useState(false);
  const [nombreInput, setNombreInput] = useState("");
  const [fechaNacInput, setFechaNacInput] = useState("");
  const [telefonoInput, setTelefonoInput] = useState("");
  const [guardandoPerfil, setGuardandoPerfil] = useState(false);
  const [feedbackPerfil, setFeedbackPerfil] = useState(null);

  const [showPlanesModal, setShowPlanesModal] = useState(false);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [showUsuarios, setShowUsuarios] = useState(false);
  const [usuariosLista, setUsuariosLista] = useState([]);
  const [perfilTab, setPerfilTab] = useState("indicadores");

  useEffect(() => {
    const unsub1 = watchPerfilPersonal(
      (p) => setPerfilPersonal(p || {}),
      () => setPerfilPersonal({})
    );
    const unsub2 = watchPushNotifConfig(
      (cfg) => setPushActivo(cfg?.activo !== false),
      () => {}
    );
    return () => {
      unsub1 && unsub1();
      unsub2 && unsub2();
    };
  }, []);

  useEffect(() => {
    if (showUsuarios || showPlanesModal) {
      const unsub = watchUsuariosRegistrados(setUsuariosLista, (err) =>
        console.error("Error cargando usuarios:", err)
      );
      return () => unsub();
    }
  }, [showUsuarios, showPlanesModal]);

  if (!user) return null;

  const nombreMostrar =
    perfilPersonal?.nombre ||
    user.displayName ||
    user.email?.split("@")[0] ||
    "Usuario";
  const inicial = nombreMostrar.charAt(0).toUpperCase();
  const edad = calcularEdad(perfilPersonal?.fechaNacimiento);
  const temaActualNombre = getThemeById(theme)?.nombre || "Tema";
  const planNombre =
    planActual?.planId === "duo"
      ? "Plan Dúo"
      : planActual?.planId === "familiar"
        ? "Plan Familiar"
        : "Individual";

  const abrirEditar = () => {
    setNombreInput(perfilPersonal?.nombre || user.displayName || "");
    setFechaNacInput(perfilPersonal?.fechaNacimiento || "");
    setTelefonoInput(perfilPersonal?.telefono || "");
    setShowEditar(true);
  };

  const guardarPerfil = async (e) => {
    e.preventDefault();
    setGuardandoPerfil(true);
    try {
      await savePerfilPersonal({
        nombre: nombreInput,
        fechaNacimiento: fechaNacInput,
        telefono: telefonoInput,
      });
      setShowEditar(false);
      setFeedbackPerfil("Perfil actualizado");
      setTimeout(() => setFeedbackPerfil(null), 2600);
    } catch (err) {
      console.error("Error guardando perfil:", err);
    } finally {
      setGuardandoPerfil(false);
    }
  };

  const handleActualizarApp = async () => {
    await forzarActualizacionApp();
  };

  const handleCerrarSesion = async () => {
    if (
      await confirm("¿Cerrar sesión?", {
        confirmLabel: "Cerrar sesión",
        danger: false,
      })
    ) {
      onSignOut();
    }
  };

  const modosActivos = [
    ...(ahorroActivo
      ? [{ id: "ahorro", label: "Modo Ahorro", Icon: PiggyBank, tone: "sage" }]
      : []),
    ...(estrategiaDeudas?.activo
      ? [
          {
            id: "deuda",
            label: `Deudas · ${
              estrategiaDeudas.metodo === "bola" ? "Bola de nieve" : "Avalancha"
            }`,
            Icon: TrendingDown,
            tone: "amber",
          },
        ]
      : []),
  ];

  return (
    <div className="despensa-perfil-page">
      {/* Cabecera centrada estilo perfil limpio */}
      <section className="despensa-perfil-hero" aria-label="Información del perfil">
        <div className="despensa-perfil-avatar-wrap">
          <img
            src={avatarUsuario}
            alt={nombreMostrar}
            className="despensa-perfil-avatar-img"
          />
          <span
            className={`despensa-perfil-sync-dot${
              synced === null ? " is-syncing" : synced ? " is-ok" : " is-off"
            }`}
            title={
              synced === null
                ? "Conectando…"
                : synced
                  ? "Sincronizado en la nube"
                  : "Sin conexión"
            }
          />
        </div>

        <h2 className="despensa-tab-font despensa-perfil-name">{nombreMostrar}</h2>
        <div className="despensa-perfil-email">{user.email}</div>

        <div className="despensa-perfil-meta-line">
          <span>{isOwner ? "Propietario" : "Cuenta personal"}</span>
          {edad !== null && (
            <>
              <span className="despensa-perfil-dot">·</span>
              <span>{edad} años</span>
            </>
          )}
          {perfilPersonal?.telefono && (
            <>
              <span className="despensa-perfil-dot">·</span>
              <span className="despensa-mono">{perfilPersonal.telefono}</span>
            </>
          )}
        </div>

        {modosActivos.length > 0 && (
          <div className="despensa-perfil-modes">
            {modosActivos.map(({ id, label, Icon, tone }) => (
              <span key={id} className={`despensa-perfil-mode-chip is-${tone}`}>
                <Icon size={12} />
                {label}
              </span>
            ))}
          </div>
        )}

        <button
          type="button"
          className="despensa-perfil-edit-btn"
          onClick={abrirEditar}
        >
          <Pencil size={15} />
          <span>Editar perfil</span>
        </button>

        {feedbackPerfil && (
          <div className="despensa-perfil-toast" role="status">
            <Check size={14} strokeWidth={2.5} />
            <span>{feedbackPerfil}</span>
          </div>
        )}
      </section>

      {/* Selector segmentado de pestañas del perfil */}
      <div
        className="despensa-perfil-segmented"
        role="tablist"
        aria-label="Secciones del perfil"
      >
        <span
          className={`despensa-perfil-seg-thumb${perfilTab === "cuenta" ? " is-second" : ""}`}
          aria-hidden="true"
        />
        <button
          type="button"
          role="tab"
          aria-selected={perfilTab === "indicadores"}
          className={`despensa-tab-font despensa-perfil-seg-btn${
            perfilTab === "indicadores" ? " is-active" : ""
          }`}
          onClick={() => setPerfilTab("indicadores")}
        >
          Indicadores
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={perfilTab === "cuenta"}
          className={`despensa-tab-font despensa-perfil-seg-btn${
            perfilTab === "cuenta" ? " is-active" : ""
          }`}
          onClick={() => setPerfilTab("cuenta")}
        >
          Cuenta
        </button>
      </div>

      {/* Pestaña: Indicadores financieros */}
      {perfilTab === "indicadores" && (
        <section
          className="despensa-perfil-section"
          role="tabpanel"
          aria-label="Indicadores financieros"
        >
          <PerfilIndicadoresFinancieros
            prestamos={prestamos}
            tarjetas={tarjetas}
            fuentesIngreso={fuentesIngreso}
            movimientos={movimientos}
            cuentas={cuentas}
            presupuesto={presupuesto}
            tipoCambio={tipoCambio}
            onNavigate={onNavigate}
          />
        </section>
      )}

      {/* Pestaña: Cuenta, preferencias y herramientas */}
      {perfilTab === "cuenta" && (
        <div className="despensa-perfil-tab-stack" role="tabpanel" aria-label="Cuenta y preferencias">
          {/* Bloque 1: Preferencias y cuenta */}
          <section className="despensa-perfil-card" aria-label="Preferencias de cuenta">
        <button
          type="button"
          className="despensa-perfil-row"
          onClick={() => setShowPlanesModal(true)}
        >
          <span className="despensa-perfil-row-icon is-purple">
            <Heart size={16} />
          </span>
          <span className="despensa-perfil-row-label">Plan de cuenta</span>
          <span className="despensa-perfil-row-value">{planNombre}</span>
          <ChevronRight size={16} className="despensa-perfil-row-chev" />
        </button>

        <button
          type="button"
          className="despensa-perfil-row has-divider"
          onClick={() => setShowThemeModal(true)}
        >
          <span className="despensa-perfil-row-icon is-sage">
            <Palette size={16} />
          </span>
          <span className="despensa-perfil-row-label">Temas y apariencia</span>
          <span className="despensa-perfil-row-value">{temaActualNombre}</span>
          <ChevronRight size={16} className="despensa-perfil-row-chev" />
        </button>

        <button
          type="button"
          className="despensa-perfil-row has-divider"
          onClick={() => onNavigate && onNavigate("notificaciones")}
        >
          <span className="despensa-perfil-row-icon is-blue">
            <Bell size={16} />
          </span>
          <span className="despensa-perfil-row-label">Notificaciones</span>
          <span className="despensa-perfil-row-value">
            {pushActivo ? "Activas" : "Pausadas"}
          </span>
          <ChevronRight size={16} className="despensa-perfil-row-chev" />
        </button>

        <button
          type="button"
          className="despensa-perfil-row has-divider"
          onClick={() => onNavigate && onNavigate("puntos")}
        >
          <span className="despensa-perfil-row-icon is-amber">
            <Trophy size={16} />
          </span>
          <span className="despensa-perfil-row-label">Puntos y recompensas</span>
          <span className="despensa-mono despensa-perfil-row-value">${puntos}</span>
          <ChevronRight size={16} className="despensa-perfil-row-chev" />
        </button>

        <button
          type="button"
          className="despensa-perfil-row has-divider"
          onClick={() => onNavigate && onNavigate("configuracion")}
        >
          <span className="despensa-perfil-row-icon is-neutral">
            <Settings size={16} />
          </span>
          <span className="despensa-perfil-row-label">Configuración general</span>
          <span className="despensa-perfil-row-value">Ajustes</span>
          <ChevronRight size={16} className="despensa-perfil-row-chev" />
        </button>
      </section>

      {/* Bloque 2: Herramientas y sesión */}
      <section className="despensa-perfil-card" aria-label="Herramientas y sesión">
        {isOwner && (
          <button
            type="button"
            className="despensa-perfil-row"
            onClick={() => setShowUsuarios(true)}
          >
            <span className="despensa-perfil-row-icon is-sage">
              <Users size={16} />
            </span>
            <span className="despensa-perfil-row-label">Directorio de usuarios</span>
            <span className="despensa-perfil-row-value">Admin</span>
            <ChevronRight size={16} className="despensa-perfil-row-chev" />
          </button>
        )}

        <button
          type="button"
          className={`despensa-perfil-row${isOwner ? " has-divider" : ""}`}
          onClick={() => setShowQr(true)}
        >
          <span className="despensa-perfil-row-icon is-blue">
            <Smartphone size={16} />
          </span>
          <span className="despensa-perfil-row-label">Vincular dispositivo</span>
          <span className="despensa-perfil-row-value">Código QR</span>
          <ChevronRight size={16} className="despensa-perfil-row-chev" />
        </button>

        <button
          type="button"
          className="despensa-perfil-row has-divider"
          onClick={handleActualizarApp}
        >
          <span className="despensa-perfil-row-icon is-neutral">
            <RotateCw size={16} />
          </span>
          <span className="despensa-perfil-row-label">Actualizar aplicación</span>
          <ChevronRight size={16} className="despensa-perfil-row-chev" />
        </button>

        <button
          type="button"
          className="despensa-perfil-row has-divider is-danger"
          onClick={handleCerrarSesion}
        >
          <span className="despensa-perfil-row-icon is-danger">
            <LogOut size={16} />
          </span>
          <span className="despensa-perfil-row-label">Cerrar sesión</span>
          <ChevronRight size={16} className="despensa-perfil-row-chev" />
        </button>
      </section>
        </div>
      )}

      {/* Bottom sheet / modal de Editar perfil */}
      {showEditar &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="despensa-clm-sheet-backdrop"
            onClick={() => setShowEditar(false)}
          >
            <div
              className="despensa-clm-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Editar perfil"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="despensa-clm-sheet-handle" />
              <div className="despensa-clm-sheet-head">
                <div>
                  <div className="despensa-clm-sheet-title">Editar perfil</div>
                  <div className="despensa-clm-sheet-sub">
                    Actualiza tus datos personales
                  </div>
                </div>
                <button
                  type="button"
                  className="despensa-clm-sheet-close"
                  onClick={() => setShowEditar(false)}
                  aria-label="Cerrar"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={guardarPerfil} className="despensa-perfil-edit-form">
                <label className="despensa-perfil-field">
                  <span className="despensa-perfil-field-label">Nombre visible</span>
                  <input
                    type="text"
                    value={nombreInput}
                    onChange={(e) => setNombreInput(e.target.value)}
                    placeholder={user.displayName || "Tu nombre"}
                    className="despensa-perfil-input"
                  />
                </label>

                <label className="despensa-perfil-field">
                  <span className="despensa-perfil-field-label">Fecha de nacimiento</span>
                  <input
                    type="date"
                    value={fechaNacInput}
                    onChange={(e) => setFechaNacInput(e.target.value)}
                    className="despensa-perfil-input"
                  />
                  <span className="despensa-perfil-field-hint">
                    Se usa para calcular tu edad automáticamente en Salud.
                  </span>
                </label>

                <label className="despensa-perfil-field">
                  <span className="despensa-perfil-field-label">Teléfono (opcional)</span>
                  <input
                    type="tel"
                    value={telefonoInput}
                    onChange={(e) => setTelefonoInput(e.target.value)}
                    placeholder="Ej. 809-000-0000"
                    className="despensa-perfil-input"
                  />
                </label>

                <button
                  type="submit"
                  disabled={guardandoPerfil}
                  className="despensa-clm-primary-btn"
                >
                  <Check size={16} strokeWidth={2.5} />
                  <span>{guardandoPerfil ? "Guardando…" : "Guardar cambios"}</span>
                </button>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Modal QR */}
      {showQr &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={() => setShowQr(false)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.52)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 1200,
              padding: 20,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 16,
                padding: 24,
                maxWidth: 320,
                width: "100%",
                textAlign: "center",
                position: "relative",
              }}
            >
              <button
                type="button"
                onClick={() => setShowQr(false)}
                style={{
                  position: "absolute",
                  top: 10,
                  right: 10,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 30,
                  height: 30,
                  borderRadius: "50%",
                  background: "transparent",
                  border: "none",
                  color: "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>

              <Smartphone size={22} style={{ color: "var(--sage)", marginBottom: 8 }} />
              <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>
                Vincula tu celular
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: "var(--ink-soft)",
                  marginBottom: 16,
                  lineHeight: 1.5,
                }}
              >
                Escanea este código con la cámara de tu celular para abrir Smart
                Finance e iniciar sesión con la misma cuenta.
              </div>

              <div
                style={{
                  display: "inline-block",
                  padding: 10,
                  background: "#fff",
                  borderRadius: 10,
                }}
              >
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
                    APP_URL
                  )}`}
                  alt="Código QR para abrir Smart Finance"
                  width={200}
                  height={200}
                  style={{ display: "block" }}
                />
              </div>

              <div
                className="despensa-mono"
                style={{
                  fontSize: 11,
                  color: "var(--ink-soft)",
                  marginTop: 12,
                  wordBreak: "break-all",
                }}
              >
                {APP_URL}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Directorio de usuarios (Solo propietario) */}
      {showUsuarios &&
        isOwner &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={() => setShowUsuarios(false)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.52)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 1200,
              padding: 20,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 16,
                padding: 22,
                maxWidth: 520,
                width: "100%",
                maxHeight: "85vh",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 14,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Users size={19} style={{ color: "var(--sage)" }} />
                  <span style={{ fontSize: 15.5, fontWeight: 700, color: "var(--ink)" }}>
                    Directorio Multi-Usuario
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowUsuarios(false)}
                  style={{
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    color: "var(--ink-soft)",
                  }}
                >
                  <X size={18} />
                </button>
              </div>

              <div
                style={{
                  overflowY: "auto",
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                {usuariosLista.length === 0 ? (
                  <SkeletonList count={3} />
                ) : (
                  usuariosLista.map((u) => {
                    const esEstePropietario =
                      u.rol === "propietario" ||
                      u.email?.toLowerCase() === "iventuramena@gmail.com";
                    return (
                      <div
                        key={u.id || u.uid}
                        style={{
                          padding: "11px 13px",
                          borderRadius: 10,
                          border: "1px solid var(--line)",
                          background: esEstePropietario
                            ? "var(--amber-bg)"
                            : "var(--paper)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
                              {u.displayName || "Usuario"}
                            </span>
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                background: esEstePropietario
                                  ? "var(--amber)"
                                  : "var(--sage-bg)",
                                color: esEstePropietario ? "#fff" : "var(--sage)",
                                padding: "1px 6px",
                                borderRadius: 4,
                              }}
                            >
                              {esEstePropietario ? "Propietario" : "Individual"}
                            </span>
                          </div>
                          <div
                            style={{
                              fontSize: 11.5,
                              color: "var(--ink-soft)",
                              marginTop: 2,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {u.email}
                          </div>
                        </div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 4,
                            color: "var(--sage)",
                            fontSize: 11,
                            flexShrink: 0,
                          }}
                        >
                          <ShieldCheck size={13} /> Activo
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Temas */}
      {showThemeModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={() => setShowThemeModal(false)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.62)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 1200,
              padding: 16,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 16,
                padding: "18px 20px",
                maxWidth: 820,
                width: "100%",
                maxHeight: "88vh",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 14,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Palette size={19} style={{ color: "var(--sage)" }} />
                  <span style={{ fontSize: 15.5, fontWeight: 700, color: "var(--ink)" }}>
                    Temas y Apariencia
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowThemeModal(false)}
                  style={{
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    color: "var(--ink-soft)",
                    display: "flex",
                    alignItems: "center",
                    padding: 4,
                  }}
                >
                  <X size={18} />
                </button>
              </div>
              <div style={{ overflowY: "auto", flex: 1 }}>
                <ThemeSelector currentTheme={theme} onSelectTheme={onSelectTheme} />
              </div>
              <div
                style={{
                  marginTop: 14,
                  paddingTop: 10,
                  borderTop: "1px solid var(--line-soft)",
                  textAlign: "right",
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowThemeModal(false)}
                  style={{
                    padding: "8px 18px",
                    borderRadius: 9,
                    background: "var(--sage)",
                    color: "var(--paper)",
                    border: "none",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Listo
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      <ModalPlanesSuscripcion
        isOpen={showPlanesModal}
        onClose={() => setShowPlanesModal(false)}
        user={user}
        isOwner={isOwner}
        planActual={planActual}
        usuariosRegistrados={usuariosLista}
      />
    </div>
  );
}
