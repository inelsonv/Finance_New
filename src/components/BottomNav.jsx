import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  TrendingDown,
  CheckSquare,
  X,
  ChevronRight,
  ChevronUp,
} from "lucide-react";
import QuickGasto from "./QuickGasto.jsx";
import {
  useNotificaciones,
  NOTIF_LEIDAS_EVENT,
  firmaNotificacion,
  leerNotifLeidas,
  marcarTodasNotifComoLeidas,
} from "./NotificationBell.jsx";

import {
  IconoCalendario,
  IconoGastos,
  IconoInicio,
  IconoCompras,
  IconoMovimientos,
  IconoCampana,
  IconoPresupuesto,
  IconoChecklist,
  IconoWallet,
  IconoBanco,
  IconoPatrimonio,
} from "./NavFlatIcons.jsx";


function activoEnGrupo(tab, grupoId) {
  if (tab === grupoId) return true;
  const prefijosPorGrupo = {
    compras: ["catalogo", "ordenes-compra"],
    "presupuesto-mensual": [
      "presupuesto",
      "presupuesto-categoria-gasto",
      "presupuesto-metodologia",
      "vacaciones",
      "vuelos",
    ],
    activos: ["activos", "seguros"],
  };
  return (prefijosPorGrupo[grupoId] || []).includes(tab);
}

const LONG_PRESS_MS = 340;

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
  const [showAbanico, setShowAbanico] = useState(false);
  const [leidas, setLeidas] = useState(() => leerNotifLeidas());

  const longPressTimerRef = useRef(null);
  const longPressTriggeredRef = useRef(false);

  const abanicoItems = useMemo(() => {
    const primerAcceso = isOwner
      ? { id: "movimientos", label: "Movimientos", icon: IconoMovimientos }
      : { id: "activos", label: "Activos", icon: IconoPatrimonio };
    return [
      { ...primerAcceso, angle: -66, order: 2 },
      { id: "wallet", label: "Wallet", icon: IconoWallet, angle: -33, order: 1 },
      {
        id: "presupuesto-mensual",
        label: "Presupuesto",
        icon: IconoPresupuesto,
        angle: 0,
        order: 0,
        featured: true,
      },
      {
        id: "checklist-pagos",
        label: "Checklist",
        icon: IconoChecklist,
        angle: 33,
        order: 1,
      },
      { id: "prestamos", label: "Préstamos", icon: IconoBanco, angle: 66, order: 2 },
    ];
  }, [isOwner]);

  const limpiarLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  useEffect(() => limpiarLongPress, [limpiarLongPress]);

  useEffect(() => {
    if (!showAbanico) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setShowAbanico(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showAbanico]);

  const handleHomePointerDown = () => {
    limpiarLongPress();
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      longPressTimerRef.current = null;
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        try {
          navigator.vibrate(12);
        } catch {
          // ignore haptic unsupported
        }
      }
      setShowOpciones(false);
      setShowAbanico(true);
    }, LONG_PRESS_MS);
  };

  const handleHomeClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (showAbanico) {
      setShowAbanico(false);
      return;
    }
    if (tab === "inicio") {
      setShowOpciones(false);
      setShowAbanico(true);
      return;
    }
    setTab("inicio");
  };

  const navegarDesdeAbanico = (destinoId) => {
    setShowAbanico(false);
    setTab(destinoId);
  };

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
      <nav className="despensa-bottomnav" aria-label="Navegación principal">
        {(() => {
          const act = activoEnGrupo(tab, "calendario");
          return (
            <button
              type="button"
              onClick={() => {
                setShowAbanico(false);
                setTab("calendario");
              }}
              className={`despensa-bottomnav-item${act ? " is-active" : ""}`}
              title="Calendario"
              aria-current={act ? "page" : undefined}
            >
              <span className="despensa-bottomnav-icon-wrap">
                <IconoCalendario active={act} size={21} />
              </span>
              <span className="despensa-bottomnav-label">Calendario</span>
            </button>
          );
        })()}

        {(() => {
          const act = tab === "checklist-pagos";
          return (
            <button
              type="button"
              onClick={() => {
                setShowAbanico(false);
                setShowOpciones(true);
              }}
              className={`despensa-bottomnav-item${act ? " is-active" : ""}`}
              title="Registrar gasto o Checklist de pagos"
              aria-current={act ? "page" : undefined}
            >
              <span className="despensa-bottomnav-icon-wrap">
                <IconoGastos active={act} size={21} />
              </span>
              <span className="despensa-bottomnav-label">Gastos</span>
            </button>
          );
        })()}

        {(() => {
          const act = tab === "inicio";
          return (
            <button
              type="button"
              onPointerDown={handleHomePointerDown}
              onPointerUp={limpiarLongPress}
              onPointerLeave={limpiarLongPress}
              onPointerCancel={limpiarLongPress}
              onContextMenu={(e) => e.preventDefault()}
              onClick={handleHomeClick}
              className={`despensa-bottomnav-item despensa-bottomnav-item--home${act ? " is-active" : ""}${showAbanico ? " is-fan-open" : ""}`}
              title={act ? "Toca o mantén presionado para accesos rápidos" : "Inicio (mantén presionado para accesos rápidos)"}
              aria-current={act ? "page" : undefined}
              aria-expanded={showAbanico}
              aria-haspopup="menu"
            >
              <span className="despensa-bottomnav-home-bump" aria-hidden="true" />
              <span className="despensa-bottomnav-home-circle">
                <IconoInicio active={false} size={22} strokeWidth={act ? 2.2 : 2} />
                {act && !showAbanico && (
                  <span className="despensa-bottomnav-home-cue" aria-hidden="true">
                    <ChevronUp size={10} strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className="despensa-bottomnav-label">Inicio</span>
            </button>
          );
        })()}

        {isOwner ? (
          (() => {
            const act = activoEnGrupo(tab, "compras");
            return (
              <button
                type="button"
                onClick={() => {
                  setShowAbanico(false);
                  setTab("compras");
                }}
                className={`despensa-bottomnav-item${act ? " is-active" : ""}`}
                title="Tienda"
                aria-current={act ? "page" : undefined}
              >
                <span className="despensa-bottomnav-icon-wrap">
                  <IconoCompras active={act} size={21} />
                </span>
                <span className="despensa-bottomnav-label">Tienda</span>
              </button>
            );
          })()
        ) : (
          (() => {
            const act = tab === "movimientos";
            return (
              <button
                type="button"
                onClick={() => {
                  setShowAbanico(false);
                  setTab("movimientos");
                }}
                className={`despensa-bottomnav-item${act ? " is-active" : ""}`}
                title="Movimientos"
                aria-current={act ? "page" : undefined}
              >
                <span className="despensa-bottomnav-icon-wrap">
                  <IconoMovimientos active={act} size={21} />
                </span>
                <span className="despensa-bottomnav-label">Movimientos</span>
              </button>
            );
          })()
        )}

        {(() => {
          const act = tab === "notificaciones";
          return (
            <button
              type="button"
              onClick={() => {
                setShowAbanico(false);
                if (notificaciones.length > 0) {
                  const actualizadas = marcarTodasNotifComoLeidas(notificaciones);
                  setLeidas(actualizadas);
                }
                setTab("notificaciones");
              }}
              className={`despensa-bottomnav-item${act ? " is-active" : ""}`}
              title="Notificaciones"
              aria-current={act ? "page" : undefined}
            >
              <span className="despensa-bottomnav-icon-wrap">
                <IconoCampana active={act} size={21} />
                {noLeidas > 0 && (
                  <span
                    className="despensa-mono despensa-bottomnav-badge"
                  >
                    {noLeidas > 99 ? "99+" : noLeidas}
                  </span>
                )}
              </span>
              <span className="despensa-bottomnav-label">Alertas</span>
            </button>
          );
        })()}
      </nav>

      {showAbanico && (
        <div
          className="despensa-abanico-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Accesos rápidos"
          onClick={() => setShowAbanico(false)}
        >
          <div
            className="despensa-abanico-stage"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="despensa-abanico-arc" aria-hidden="true" />

            {abanicoItems.map((item) => {
              const Icon = item.icon;
              const rad = (item.angle * Math.PI) / 180;
              const fx = Number(Math.sin(rad).toFixed(4));
              const fy = Number((-Math.cos(rad)).toFixed(4));
              const activo = activoEnGrupo(tab, item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onClick={() => navegarDesdeAbanico(item.id)}
                  className={`despensa-abanico-item${activo ? " is-active" : ""}${item.featured ? " is-featured" : ""}`}
                  style={{
                    "--fan-x": fx,
                    "--fan-y": fy,
                    "--fan-delay": `${item.order * 36}ms`,
                  }}
                >
                  <span className="despensa-abanico-circle">
                    <Icon active={activo} size={22} />
                  </span>
                  <span className="despensa-abanico-label">{item.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setShowAbanico(false)}
              className="despensa-abanico-close"
              aria-label="Cerrar accesos rápidos"
              title="Cerrar"
            >
              <X size={20} strokeWidth={2.5} />
            </button>
          </div>
        </div>
      )}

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
