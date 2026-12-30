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
import { calcularResumenQuincena } from "../lib/quincenaResumen";
import { periodoActualConfigurado } from "../lib/quincenaConfig";

import {
  IconoCalendario,
  IconoGastos,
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

const LONG_PRESS_MS = 240;
const DRAG_OPEN_THRESHOLD = 18;
const CENTER_DEAD_ZONE = 30;
const CIRCLE_MAGNET_RADIUS = 56;
const MAX_FAN_DRAG_RADIUS = 240;
const MAX_FAN_ANGLE_DEG = 114;

function vibrarSuave(ms = 8) {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(ms);
    } catch {
      // ignore haptic unsupported
    }
  }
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
  ingresosReportados = [],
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
  renovaciones = [],
  tipoCambio,
  liquidezTarjetaConfig = null,
}) {
  const [quickGastoModo, setQuickGastoModo] = useState(null);
  const [showOpciones, setShowOpciones] = useState(false);
  const [showAbanico, setShowAbanico] = useState(false);
  const [hoveredAbanicoId, setHoveredAbanicoId] = useState(null);
  const [leidas, setLeidas] = useState(() => leerNotifLeidas());

  const longPressTimerRef = useRef(null);
  const suppressClickTimerRef = useRef(null);
  const suppressNextClickRef = useRef(false);
  const showAbanicoRef = useRef(false);
  const hoveredAbanicoIdRef = useRef(null);
  const stageRef = useRef(null);
  const itemCircleRefs = useRef({});
  const dragRef = useRef({
    active: false,
    pointerId: null,
    originX: 0,
    originY: 0,
    openedInSession: false,
    startedInBackdrop: false,
    moved: false,
  });

  useEffect(() => {
    showAbanicoRef.current = showAbanico;
    if (!showAbanico) {
      hoveredAbanicoIdRef.current = null;
      setHoveredAbanicoId(null);
    }
  }, [showAbanico]);

  const alertaPresupuesto = useMemo(() => {
    if (!presupuesto) return { nivel: null, pct: 0 };
    const { year, month, quincena } = periodoActualConfigurado(diasCobro);
    if (presupuestoYear && year !== presupuestoYear) {
      return { nivel: null, pct: 0 };
    }
    const resumen = calcularResumenQuincena({
      year,
      month,
      quincena,
      presupuesto,
      categoriasGasto,
      prestamos,
      contratos,
      movimientos,
      diasCobro,
      eventos,
      tarjetas,
    });
    if (!resumen || resumen.presupuestado <= 0) {
      return { nivel: null, pct: 0 };
    }
    const rawPct = (resumen.gastado / resumen.presupuestado) * 100;
    const pct = Math.round(rawPct);
    const nivel = rawPct >= 90 ? "danger" : rawPct >= 80 ? "warn" : null;
    return { nivel, pct };
  }, [
    presupuesto,
    presupuestoYear,
    diasCobro,
    categoriasGasto,
    prestamos,
    contratos,
    movimientos,
    eventos,
    tarjetas,
  ]);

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

  const actualizarHovered = useCallback((nextId) => {
    if (hoveredAbanicoIdRef.current === nextId) return;
    hoveredAbanicoIdRef.current = nextId;
    setHoveredAbanicoId(nextId);
    if (nextId) vibrarSuave(7);
  }, []);

  const marcarSuppressClick = useCallback(() => {
    suppressNextClickRef.current = true;
    if (suppressClickTimerRef.current) clearTimeout(suppressClickTimerRef.current);
    suppressClickTimerRef.current = setTimeout(() => {
      suppressNextClickRef.current = false;
      suppressClickTimerRef.current = null;
    }, 320);
  }, []);

  const limpiarLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const navegarDesdeAbanico = useCallback(
    (destinoId) => {
      hoveredAbanicoIdRef.current = null;
      setHoveredAbanicoId(null);
      setShowAbanico(false);
      setTab(destinoId);
    },
    [setTab]
  );

  const detectarOpcionCercana = useCallback(
    (clientX, clientY, { requireDirectHit = false } = {}) => {
      // 1. Proximidad directa a los círculos renderizados del abanico
      let closestByCircle = null;
      let minCircleDist = Infinity;
      for (const item of abanicoItems) {
        const el = itemCircleRefs.current[item.id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const d = Math.hypot(clientX - cx, clientY - cy);
        if (d < minCircleDist) {
          minCircleDist = d;
          closestByCircle = item.id;
        }
      }
      if (closestByCircle && minCircleDist <= CIRCLE_MAGNET_RADIUS) {
        return closestByCircle;
      }
      if (requireDirectHit) return null;

      // 2. Dirección radial desde el centro del abanico (permite deslizar el dedo hacia un lado)
      let originX = dragRef.current.originX;
      let originY = dragRef.current.originY;
      if (stageRef.current) {
        const stageRect = stageRef.current.getBoundingClientRect();
        originX = stageRect.left;
        originY = stageRect.top;
      }

      const dx = clientX - originX;
      const dy = clientY - originY;
      const dist = Math.hypot(dx, dy);
      if (dist < CENTER_DEAD_ZONE || dist > MAX_FAN_DRAG_RADIUS) return null;

      const angleDeg = (Math.atan2(dx, -dy) * 180) / Math.PI;
      if (Math.abs(angleDeg) > MAX_FAN_ANGLE_DEG) return null;

      let closestByAngle = null;
      let minAngleDiff = Infinity;
      for (const item of abanicoItems) {
        const diff = Math.abs(item.angle - angleDeg);
        if (diff < minAngleDiff) {
          minAngleDiff = diff;
          closestByAngle = item.id;
        }
      }
      return closestByAngle;
    },
    [abanicoItems]
  );

  const abrirAbanicoDesdeGesto = useCallback(() => {
    if (showAbanicoRef.current) return;
    showAbanicoRef.current = true;
    dragRef.current.openedInSession = true;
    vibrarSuave(12);
    setShowOpciones(false);
    setShowAbanico(true);
  }, []);

  const finalizarDrag = useCallback(() => {
    limpiarLongPress();
    dragRef.current.active = false;
    dragRef.current.pointerId = null;
    dragRef.current.openedInSession = false;
    dragRef.current.startedInBackdrop = false;
    dragRef.current.moved = false;
  }, [limpiarLongPress]);

  useEffect(() => {
    const onWindowPointerMove = (e) => {
      const drag = dragRef.current;
      if (!drag.active || e.pointerId !== drag.pointerId) return;

      const moveDx = e.clientX - drag.startX;
      const moveDy = e.clientY - drag.startY;
      const moveDist = Math.hypot(moveDx, moveDy);

      if (moveDist > 8) drag.moved = true;

      // Si arrastra hacia arriba o hacia los lados desde Inicio, abrir el abanico al instante
      if (!showAbanicoRef.current) {
        if (moveDist >= DRAG_OPEN_THRESHOLD && moveDy <= 16) {
          limpiarLongPress();
          abrirAbanicoDesdeGesto();
        } else {
          return;
        }
      }

      const cercana = detectarOpcionCercana(e.clientX, e.clientY);
      actualizarHovered(cercana);
    };

    const onWindowPointerUp = (e) => {
      const drag = dragRef.current;
      if (!drag.active || e.pointerId !== drag.pointerId) return;

      const openedInSession = drag.openedInSession;
      const startedInBackdrop = drag.startedInBackdrop;
      const moved = drag.moved;
      const destino = hoveredAbanicoIdRef.current;

      finalizarDrag();

      if (destino && showAbanicoRef.current) {
        marcarSuppressClick();
        navegarDesdeAbanico(destino);
        return;
      }

      if (openedInSession) {
        // Mantuvo presionado sin deslizar a una opción: dejar el abanico abierto
        marcarSuppressClick();
        return;
      }

      if (startedInBackdrop && moved) {
        marcarSuppressClick();
        actualizarHovered(null);
      }
    };

    const onWindowPointerCancel = (e) => {
      const drag = dragRef.current;
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      finalizarDrag();
      actualizarHovered(null);
    };

    const onWindowTouchMove = (e) => {
      if (dragRef.current.active && showAbanicoRef.current) {
        e.preventDefault();
      }
    };

    window.addEventListener("pointermove", onWindowPointerMove);
    window.addEventListener("pointerup", onWindowPointerUp);
    window.addEventListener("pointercancel", onWindowPointerCancel);
    window.addEventListener("touchmove", onWindowTouchMove, { passive: false });
    return () => {
      window.removeEventListener("pointermove", onWindowPointerMove);
      window.removeEventListener("pointerup", onWindowPointerUp);
      window.removeEventListener("pointercancel", onWindowPointerCancel);
      window.removeEventListener("touchmove", onWindowTouchMove);
    };
  }, [
    abrirAbanicoDesdeGesto,
    actualizarHovered,
    detectarOpcionCercana,
    finalizarDrag,
    limpiarLongPress,
    marcarSuppressClick,
    navegarDesdeAbanico,
  ]);

  useEffect(() => {
    return () => {
      limpiarLongPress();
      if (suppressClickTimerRef.current) clearTimeout(suppressClickTimerRef.current);
    };
  }, [limpiarLongPress]);

  useEffect(() => {
    if (!showAbanico) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setShowAbanico(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showAbanico]);

  const handleHomePointerDown = (e) => {
    if (e.button && e.button !== 0) return;
    limpiarLongPress();
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left + rect.width / 2,
      originY: rect.top + rect.height / 2,
      openedInSession: false,
      startedInBackdrop: false,
      moved: false,
    };

    if (!showAbanicoRef.current) {
      longPressTimerRef.current = setTimeout(() => {
        longPressTimerRef.current = null;
        if (!dragRef.current.active) return;
        abrirAbanicoDesdeGesto();
      }, LONG_PRESS_MS);
    }
  };

  const handleBackdropPointerDown = (e) => {
    if (e.button && e.button !== 0) return;
    if (e.target.closest?.(".despensa-abanico-close")) return;

    let originX = e.clientX;
    let originY = e.clientY;
    if (stageRef.current) {
      const stageRect = stageRef.current.getBoundingClientRect();
      originX = stageRect.left;
      originY = stageRect.top;
    }

    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX,
      originY,
      openedInSession: false,
      startedInBackdrop: true,
      moved: false,
    };

    const cercana = detectarOpcionCercana(e.clientX, e.clientY, { requireDirectHit: true });
    actualizarHovered(cercana);
  };

  const handleHomeClick = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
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

  const handleBackdropClick = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    setShowAbanico(false);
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
    ingresosReportados,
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
    renovaciones,
    tipoCambio,
    liquidezTarjetaConfig,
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
          const act = showOpciones || Boolean(quickGastoModo);
          return (
            <button
              type="button"
              onClick={() => {
                setShowAbanico(false);
                setShowOpciones(true);
              }}
              className={`despensa-bottomnav-item${act ? " is-active" : ""}`}
              title="Registrar gasto o Checklist de pagos"
              aria-expanded={showOpciones}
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
          const budgetClass =
            alertaPresupuesto.nivel === "danger"
              ? " is-budget-danger"
              : alertaPresupuesto.nivel === "warn"
                ? " is-budget-warn"
                : "";
          const baseTitle = act
            ? "Toca, o mantén presionado y desliza para elegir"
            : "Inicio (mantén presionado y desliza para accesos rápidos)";
          const homeTitle = alertaPresupuesto.nivel
            ? `Inicio · Presupuesto al ${alertaPresupuesto.pct}% (${act ? "toca para abrir accesos rápidos" : "mantén presionado para abrir accesos rápidos"})`
            : baseTitle;
          return (
            <button
              type="button"
              onPointerDown={handleHomePointerDown}
              onContextMenu={(e) => e.preventDefault()}
              onClick={handleHomeClick}
              className={`despensa-bottomnav-item despensa-bottomnav-item--home${act ? " is-active" : ""}${showAbanico ? " is-fan-open" : ""}${budgetClass}`}
              title={homeTitle}
              aria-label={alertaPresupuesto.nivel ? `Inicio, presupuesto al ${alertaPresupuesto.pct}%` : "Inicio"}
              aria-current={act ? "page" : undefined}
              aria-expanded={showAbanico}
              aria-haspopup="menu"
            >
              <span className="despensa-bottomnav-home-circle">
                <svg
                  className="despensa-bottomnav-home-emblem"
                  width="32"
                  height="32"
                  viewBox="8 8 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="sf-bottomnav-grad" x1="10" y1="10" x2="30" y2="30" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="var(--home-mark-top, #4ade80)" />
                      <stop offset="100%" stopColor="var(--home-mark-bottom, #22c55e)" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M11 13.5C11 11.567 12.567 10 14.5 10H25.5C27.433 10 29 11.567 29 13.5V14.5H16.5C14.567 14.5 13 16.067 13 18V18H11V13.5Z"
                    fill="url(#sf-bottomnav-grad)"
                  />
                  <path
                    d="M13 18.5C13 17.119 14.119 16 15.5 16H25C26.105 16 27 16.895 27 18V19.5C27 20.881 25.881 22 24.5 22H15.5C14.119 22 13 20.881 13 19.5V18.5Z"
                    fill="var(--home-mark-mid, #ffffff)"
                  />
                  <path
                    d="M11 26.5C11 24.567 12.567 23 14.5 23H27V26.5C27 28.433 25.433 30 23.5 30H14.5C12.567 30 11 28.433 11 26.5Z"
                    fill="url(#sf-bottomnav-grad)"
                  />
                  <circle cx="27.5" cy="12.5" r="2.1" fill="var(--home-mark-dot, #fbbf24)" />
                </svg>
                {act && !showAbanico && (
                  <span className="despensa-bottomnav-home-cue" aria-hidden="true">
                    <ChevronUp size={9} strokeWidth={2.75} />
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
          className={`despensa-abanico-backdrop${hoveredAbanicoId ? " is-scrubbing" : ""}`}
          role="dialog"
          aria-modal="true"
          aria-label="Accesos rápidos"
          onPointerDown={handleBackdropPointerDown}
          onContextMenu={(e) => e.preventDefault()}
          onClick={handleBackdropClick}
        >
          <div
            ref={stageRef}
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
              const hovered = hoveredAbanicoId === item.id;
              const alertNivel =
                item.id === "presupuesto-mensual" ? alertaPresupuesto.nivel : null;
              const alertClass =
                alertNivel === "danger"
                  ? " is-alert-danger"
                  : alertNivel === "warn"
                    ? " is-alert-warn"
                    : "";
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  aria-label={
                    alertNivel
                      ? `${item.label} (${alertaPresupuesto.pct}% del presupuesto consumido)`
                      : item.label
                  }
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse" && !dragRef.current.active) {
                      actualizarHovered(item.id);
                    }
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === "mouse" && !dragRef.current.active) {
                      actualizarHovered(null);
                    }
                  }}
                  onClick={() => {
                    if (suppressNextClickRef.current) {
                      suppressNextClickRef.current = false;
                      return;
                    }
                    navegarDesdeAbanico(item.id);
                  }}
                  className={`despensa-abanico-item${activo ? " is-active" : ""}${hovered ? " is-hovered" : ""}${item.featured ? " is-featured" : ""}${alertClass}`}
                  style={{
                    "--fan-x": fx,
                    "--fan-y": fy,
                    "--fan-delay": `${item.order * 36}ms`,
                  }}
                >
                  <span
                    ref={(el) => {
                      if (el) itemCircleRefs.current[item.id] = el;
                      else delete itemCircleRefs.current[item.id];
                    }}
                    className="despensa-abanico-circle"
                  >
                    <Icon active={activo || hovered} size={22} />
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
          fuentesIngreso={fuentesIngreso}
          ingresosPuntuales={ingresosPuntuales}
          ingresosReportados={ingresosReportados}
          contratos={contratos}
          eventos={eventos}
          renovaciones={renovaciones}
          checklistTodos={checklistTodos}
          tipoCambio={tipoCambio}
          liquidezTarjetaConfig={liquidezTarjetaConfig}
        />
      )}
    </>
  );
}
