import React, { useEffect, useState } from "react";
import {
  TrendingDown,
  CheckSquare,
  X,
  ChevronRight,
} from "lucide-react";
import QuickGasto from "./QuickGasto.jsx";
import {
  useNotificaciones,
  NOTIF_LEIDAS_EVENT,
  firmaNotificacion,
  leerNotifLeidas,
  marcarTodasNotifComoLeidas,
} from "./NotificationBell.jsx";

function IconoCalendario({ active }) {
  if (active) {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="3" fill="currentColor" />
        <rect x="7.2" y="2.5" width="2.2" height="4.2" rx="1.1" fill="currentColor" />
        <rect x="14.6" y="2.5" width="2.2" height="4.2" rx="1.1" fill="currentColor" />
        <rect x="3" y="9.2" width="18" height="1.6" fill="var(--card)" />
        <rect x="7" y="13" width="3" height="2.6" rx="0.7" fill="var(--card)" />
        <rect x="14" y="13" width="3" height="2.6" rx="0.7" fill="var(--card)" />
        <rect x="7" y="17" width="3" height="2.4" rx="0.7" fill="var(--card)" />
      </svg>
    );
  }
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M8 2.8v3.6M16 2.8v3.6M3.5 9.8h17" />
    </svg>
  );
}

function IconoGastos({ active }) {
  if (active) {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="3.5" fill="currentColor" />
        <path
          d="M6.8 9.2l3.8 3.8 2.7-2.7 3.9 3.9M14.2 14.2h3v-3"
          stroke="var(--card)"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 7.5l6.2 6.2 3.8-3.8 7 7" />
      <path d="M15.5 16.9h5v-5" />
    </svg>
  );
}

function IconoInicio({ active }) {
  if (active) {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M3.2 10.6L11.2 3.7a1.25 1.25 0 0 1 1.6 0l8 6.9a1 1 0 0 1 .35.76V19.3A1.7 1.7 0 0 1 19.45 21h-4.7v-5.6a1.1 1.1 0 0 0-1.1-1.1h-3.3a1.1 1.1 0 0 0-1.1 1.1V21h-4.7a1.7 1.7 0 0 1-1.7-1.7v-7.94a1 1 0 0 1 .35-.76Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 10.5L12 3.5l8.5 7v8.7a1.3 1.3 0 0 1-1.3 1.3H4.8a1.3 1.3 0 0 1-1.3-1.3v-8.7Z" />
      <path d="M9.5 20.5v-6.2h5v6.2" />
    </svg>
  );
}

function IconoCompras({ active }) {
  if (active) {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M2.8 4.4h2.5a1 1 0 0 1 .97.76l.5 2.04h13.5a1 1 0 0 1 .97 1.24l-1.5 6.1a2 2 0 0 1-1.94 1.52H8.56a2 2 0 0 1-1.95-1.56L4.6 6.4H2.8a1 1 0 1 1 0-2Z"
          fill="currentColor"
        />
        <circle cx="9.2" cy="19.6" r="1.75" fill="currentColor" />
        <circle cx="17.6" cy="19.6" r="1.75" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 4.8h2.4l2.1 9.6a1.4 1.4 0 0 0 1.37 1.1h8.7a1.4 1.4 0 0 0 1.36-1.07l1.37-5.63H6.5" />
      <circle cx="9.2" cy="19.5" r="1.35" />
      <circle cx="17.5" cy="19.5" r="1.35" />
    </svg>
  );
}

function IconoMovimientos({ active }) {
  if (active) {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="3.5" fill="currentColor" />
        <path
          d="M7.2 9.4h9.6m0 0-2.2-2.2m2.2 2.2-2.2 2.2M16.8 14.6H7.2m0 0 2.2-2.2m-2.2 2.2 2.2 2.2"
          stroke="var(--card)"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 8.5h15m0 0-3.2-3.2m3.2 3.2-3.2 3.2M19.5 15.5h-15m0 0 3.2-3.2m-3.2 3.2 3.2 3.2" />
    </svg>
  );
}

function IconoCampana({ active }) {
  if (active) {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M18.2 9.3a6.2 6.2 0 1 0-12.4 0c0 4.5-1.6 6.2-2.3 6.9a.85.85 0 0 0 .6 1.45h15.8a.85.85 0 0 0 .6-1.45c-.7-.7-2.3-2.4-2.3-6.9Z"
          fill="currentColor"
        />
        <path d="M9.4 19a2.7 2.7 0 0 0 5.2 0H9.4Z" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 9.3a6 6 0 0 0-12 0c0 4.8-1.9 6.5-2.5 7.1h17c-.6-.6-2.5-2.3-2.5-7.1Z" />
      <path d="M9.8 19.3a2.3 2.3 0 0 0 4.4 0" />
    </svg>
  );
}

function activoEnGrupo(tab, grupoId) {
  if (tab === grupoId) return true;
  const prefijosPorGrupo = {
    compras: ["catalogo", "ordenes-compra"],
  };
  return (prefijosPorGrupo[grupoId] || []).includes(tab);
}

export default function BottomNav({
  tab,
  setTab,
  isOwner = false,
  categoriasGasto,
  prestamos,
  tarjetas,
  membresias,
  contratos,
  movimientos,
  products,
  entidades,
  fuentesIngreso,
  eventos,
  presupuesto,
  presupuestoYear,
  seguros,
  ingresosPuntuales,
  ajustesPresupuesto,
  sugerenciasInversion,
  diasCobro,
  habitosPenalizaciones,
  versiculoHoy,
  habitos,
  habitosRegistro,
  cuentas = [],
  puntos = 0,
  puntosHistorial = [],
  checklistTodos,
  saludControles = [],
}) {
  const [quickGastoModo, setQuickGastoModo] = useState(null);
  const [showOpciones, setShowOpciones] = useState(false);
  const [leidas, setLeidas] = useState(() => leerNotifLeidas());

  useEffect(() => {
    const sync = () => setLeidas(leerNotifLeidas());
    window.addEventListener(NOTIF_LEIDAS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(NOTIF_LEIDAS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const notificaciones = useNotificaciones({
    prestamos,
    tarjetas,
    membresias,
    contratos,
    movimientos,
    products,
    entidades,
    eventos,
    fuentesIngreso,
    presupuesto,
    presupuestoYear,
    seguros,
    categoriasGasto,
    ingresosPuntuales,
    ajustesPresupuesto,
    sugerenciasInversion,
    diasCobro,
    habitosPenalizaciones,
    versiculoHoy,
    habitos,
    habitosRegistro,
    isOwner,
    checklistTodos,
    saludControles,
  });
  const noLeidas = notificaciones.filter((n) => !leidas.has(firmaNotificacion(n))).length;

  useEffect(() => {
    if (tab === "notificaciones" && notificaciones.length > 0) {
      const hayPendientes = notificaciones.some((n) => !leidas.has(firmaNotificacion(n)));
      if (hayPendientes) {
        const actualizadas = marcarTodasNotifComoLeidas(notificaciones);
        setLeidas(actualizadas);
      }
    }
  }, [tab, notificaciones, leidas]);

  return (
    <>
      <nav className={`despensa-bottomnav${tab === "asistente" ? " despensa-bottomnav--assistant" : ""}`}>
        {(() => {
          const act = activoEnGrupo(tab, "calendario");
          return (
            <button
              onClick={() => setTab("calendario")}
              className={`despensa-bottomnav-item${act ? " is-active" : ""}`}
              title="Calendario"
              style={{ color: act ? "var(--sage)" : "var(--ink-soft)" }}
            >
              <IconoCalendario active={act} />
              {act && <span className="despensa-bottomnav-dot" />}
            </button>
          );
        })()}

        {(() => {
          const act = tab === "checklist-pagos";
          return (
            <button
              onClick={() => setShowOpciones(true)}
              className={`despensa-bottomnav-item${act ? " is-active" : ""}`}
              title="Registrar gasto o Checklist de pagos"
              style={{ color: act ? "var(--sage)" : "var(--ink-soft)" }}
            >
              <IconoGastos active={act} />
              {act && <span className="despensa-bottomnav-dot" />}
            </button>
          );
        })()}

        {(() => {
          const act = tab === "inicio";
          return (
            <button
              onClick={() => setTab("inicio")}
              className={`despensa-bottomnav-item${act ? " is-active" : ""}`}
              title="Inicio"
              style={{ color: act ? "var(--sage)" : "var(--ink-soft)" }}
            >
              <IconoInicio active={act} />
              {act && <span className="despensa-bottomnav-dot" />}
            </button>
          );
        })()}

        {isOwner ? (
          (() => {
            const act = activoEnGrupo(tab, "compras");
            return (
              <button
                onClick={() => setTab("compras")}
                className={`despensa-bottomnav-item${act ? " is-active" : ""}`}
                title="Compras"
                style={{ color: act ? "var(--sage)" : "var(--ink-soft)" }}
              >
                <IconoCompras active={act} />
                {act && <span className="despensa-bottomnav-dot" />}
              </button>
            );
          })()
        ) : (
          (() => {
            const act = tab === "movimientos";
            return (
              <button
                onClick={() => setTab("movimientos")}
                className={`despensa-bottomnav-item${act ? " is-active" : ""}`}
                title="Movimientos"
                style={{ color: act ? "var(--sage)" : "var(--ink-soft)" }}
              >
                <IconoMovimientos active={act} />
                {act && <span className="despensa-bottomnav-dot" />}
              </button>
            );
          })()
        )}

        {(() => {
          const act = tab === "notificaciones";
          return (
            <button
              onClick={() => {
                if (notificaciones.length > 0) {
                  const actualizadas = marcarTodasNotifComoLeidas(notificaciones);
                  setLeidas(actualizadas);
                }
                setTab("notificaciones");
              }}
              className={`despensa-bottomnav-item${act ? " is-active" : ""}`}
              title="Notificaciones"
              style={{ color: act ? "var(--sage)" : "var(--ink-soft)" }}
            >
              <div style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                <IconoCampana active={act} />
                {noLeidas > 0 && (
                  <span
                    className="despensa-mono"
                    style={{
                      position: "absolute",
                      top: -4,
                      right: -7,
                      minWidth: 16,
                      height: 16,
                      borderRadius: 10,
                      background: "var(--stamp)",
                      color: "#fff",
                      fontSize: 9.5,
                      fontWeight: 700,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "0 3.5px",
                      border: "1.5px solid var(--card)",
                      lineHeight: 1,
                      pointerEvents: "none",
                      zIndex: 2,
                    }}
                  >
                    {noLeidas > 99 ? "99+" : noLeidas}
                  </span>
                )}
              </div>
              {act && <span className="despensa-bottomnav-dot" />}
            </button>
          );
        })()}
      </nav>

      {showOpciones && (
        <div
          onClick={() => setShowOpciones(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.55)",
            backdropFilter: "blur(2px)",
            WebkitBackdropFilter: "blur(2px)",
            zIndex: 300,
            display: "flex",
            alignItems: "flex-end",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxHeight: "calc(100dvh - 24px)",
              overflowY: "auto",
              WebkitOverflowScrolling: "touch",
              background: "var(--card)",
              borderTop: "1px solid var(--line)",
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              padding: "12px 16px calc(env(safe-area-inset-bottom, 0px) + 20px)",
              boxShadow: "0 -10px 40px rgba(0,0,0,0.35)",
            }}
          >
            {/* Handle bar */}
            <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
              <div style={{ width: 40, height: 4, borderRadius: 4, background: "var(--line)" }} />
            </div>

            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <div>
                <div className="despensa-tab-font" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)" }}>
                  Acciones rápidas
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 2 }}>
                  ¿Qué deseas realizar en este momento?
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOpciones(false)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 30,
                  height: 30,
                  borderRadius: "50%",
                  background: "var(--paper)",
                  border: "1px solid var(--line)",
                  color: "var(--ink-soft)",
                  cursor: "pointer",
                }}
                aria-label="Cerrar opciones"
              >
                <X size={16} />
              </button>
            </div>

            {/* Opciones */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {/* Opción 1: Registrar gasto rápido */}
              <button
                type="button"
                onClick={() => {
                  setShowOpciones(false);
                  setQuickGastoModo("gasto");
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  padding: "14px 14px",
                  borderRadius: 14,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  textAlign: "left",
                  cursor: "pointer",
                  width: "100%",
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: "rgba(239, 68, 68, 0.12)",
                    color: "var(--stamp, #ef4444)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <TrendingDown size={22} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: "var(--ink)", marginBottom: 2 }}>
                    Registrar gasto rápido
                  </div>
                  <div style={{ fontSize: 12, color: "var(--ink-soft)", lineHeight: 1.35 }}>
                    Compras pequeñas, combustible, salidas o gastos cotidianos
                  </div>
                </div>
                <ChevronRight size={18} style={{ color: "var(--ink-soft)", flexShrink: 0 }} />
              </button>

              {/* Opción 2: Ir al Checklist de pagos */}
              <button
                type="button"
                onClick={() => {
                  setShowOpciones(false);
                  setTab("checklist-pagos");
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  padding: "14px 14px",
                  borderRadius: 14,
                  border: "1.5px solid rgba(16, 185, 129, 0.4)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  textAlign: "left",
                  cursor: "pointer",
                  width: "100%",
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: "rgba(16, 185, 129, 0.14)",
                    color: "var(--sage, #10b981)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <CheckSquare size={22} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: "var(--ink)", marginBottom: 2, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span>Ir al Checklist de pagos</span>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: "1px 6px",
                        borderRadius: 6,
                        background: "var(--sage-bg)",
                        color: "var(--sage)",
                        border: "1px solid rgba(16, 185, 129, 0.25)",
                      }}
                    >
                      Préstamos
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--ink-soft)", lineHeight: 1.35 }}>
                    Pagar préstamos (PT01, etc.), tarjetas y obligaciones quincenales
                  </div>
                </div>
                <ChevronRight size={18} style={{ color: "var(--ink-soft)", flexShrink: 0 }} />
              </button>
            </div>

            {/* Botón cancelar */}
            <button
              type="button"
              onClick={() => setShowOpciones(false)}
              style={{
                width: "100%",
                marginTop: 14,
                padding: "12px",
                borderRadius: 12,
                border: "1px solid var(--line)",
                background: "transparent",
                color: "var(--ink-soft)",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {quickGastoModo && (
        <QuickGasto
          categoriasGasto={categoriasGasto}
          initialModo={quickGastoModo}
          onClose={() => setQuickGastoModo(null)}
          tarjetas={tarjetas}
          cuentas={cuentas}
          prestamos={prestamos}
          movimientos={movimientos}
          presupuesto={presupuesto}
          presupuestoYear={presupuestoYear}
          diasCobro={diasCobro}
          puntos={puntos}
          puntosHistorial={puntosHistorial}
        />
      )}
    </>
  );
}
