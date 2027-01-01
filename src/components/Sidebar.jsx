import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  MoreHorizontal,
  Pin,
  PinOff,
  X,
  RotateCcw,
} from "lucide-react";
import { SmartFinanceMark } from "./SmartFinanceLogo.jsx";
import {
  IconoInicio,
  IconoMovimientos,
  IconoCompras,
  IconoCalendario,
  IconoChecklist,
  IconoPresupuesto,
  IconoDeudas,
  IconoSalud,
  IconoRegalos,
  IconoViajes,
  IconoPatrimonio,
  IconoDirectorio,
  IconoAgentes,
  IconoBlog,
  IconoCombustible,
} from "./NavFlatIcons.jsx";

const PINNED_STORAGE_KEY = "smart-finance-sidebar-pinned-v1";
const PINNED_COMBUSTIBLE_MIGRATION_KEY = "smart-finance-sidebar-pinned-combustible-v1";

const ALL_NAV_ITEMS = [
  { id: "inicio", label: "Inicio", icon: IconoInicio },
  { id: "movimientos", label: "Movimientos", icon: IconoMovimientos },
  { id: "blog", label: "Blog", icon: IconoBlog },
  {
    id: "compras",
    label: "Compras",
    icon: IconoCompras,
    children: [
      { id: "catalogo", label: "Catálogo" },
      { id: "ordenes-compra", label: "Órdenes de compra" },
    ],
  },
  { id: "calendario", label: "Calendario", icon: IconoCalendario },
  { id: "checklist-pagos", label: "Checklist de pagos", icon: IconoChecklist },
  { id: "combustible", label: "Abastecimiento", icon: IconoCombustible },
  {
    id: "presupuesto",
    defaultTab: "presupuesto-mensual",
    label: "Presupuesto",
    icon: IconoPresupuesto,
    children: [
      { id: "presupuesto-metodologia", label: "Tipos de Presupuesto" },
      { id: "presupuesto-categoria-gasto", label: "Categoría de gasto" },
    ],
  },
  {
    id: "deudas-pagos",
    defaultTab: "prestamos",
    groupOnly: true,
    label: "Deudas",
    icon: IconoDeudas,
    children: [
      { id: "prestamos", label: "Préstamos" },
      { id: "tarjetas", label: "Tarjetas" },
      { id: "estrategia-deudas", label: "Estrategia de deudas" },
      { id: "membresias", label: "Membresías y suscripciones" },
      { id: "contratos", label: "Contratos" },
    ],
  },
  {
    id: "salud-grupo",
    defaultTab: "salud",
    groupOnly: true,
    label: "Salud",
    icon: IconoSalud,
    children: [
      { id: "salud", label: "Chequeos y médicos" },
      { id: "habitos", label: "Salud y Hábitos" },
    ],
  },
  {
    id: "deseos-regalos",
    defaultTab: "lista-deseos",
    groupOnly: true,
    label: "Deseos y Regalos",
    icon: IconoRegalos,
    children: [
      { id: "lista-deseos", label: "Lista de deseos" },
      { id: "lista-regalos", label: "Lista de regalos" },
    ],
  },
  {
    id: "viajes",
    defaultTab: "vacaciones",
    groupOnly: true,
    label: "Viajes",
    icon: IconoViajes,
    children: [
      { id: "vacaciones", label: "Vacaciones" },
      { id: "vuelos", label: "Consultar Vuelos" },
    ],
  },
  {
    id: "patrimonio",
    defaultTab: "activos",
    groupOnly: true,
    label: "Patrimonio y Wallet",
    icon: IconoPatrimonio,
    children: [
      { id: "activos", label: "Activos" },
      { id: "seguros", label: "Seguros" },
      { id: "renovaciones", label: "Renovaciones y Trámites" },
      { id: "wallet", label: "Wallet" },
      { id: "lealtad", label: "Programas de lealtad" },
    ],
  },
  {
    id: "directorio",
    defaultTab: "contactos",
    groupOnly: true,
    label: "Directorio",
    icon: IconoDirectorio,
    children: [
      { id: "contactos", label: "Contactos" },
      { id: "entidades", label: "Entidades" },
    ],
  },
  { id: "agentes", label: "Agentes", icon: IconoAgentes },
];

const DEFAULT_PINNED_IDS = [
  "inicio",
  "movimientos",
  "compras",
  "agentes",
  "calendario",
  "checklist-pagos",
  "combustible",
  "presupuesto",
  "deudas-pagos",
];

function loadPinnedIds() {
  try {
    const raw = localStorage.getItem(PINNED_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const valid = new Set(ALL_NAV_ITEMS.map((i) => i.id));
        const filtered = parsed.filter((id) => valid.has(id));
        if (filtered.length > 0) {
          if (
            !filtered.includes("combustible") &&
            !localStorage.getItem(PINNED_COMBUSTIBLE_MIGRATION_KEY)
          ) {
            const idxChecklist = filtered.indexOf("checklist-pagos");
            const next = [...filtered];
            if (idxChecklist >= 0) next.splice(idxChecklist + 1, 0, "combustible");
            else next.push("combustible");
            localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(next));
            localStorage.setItem(PINNED_COMBUSTIBLE_MIGRATION_KEY, "1");
            return next;
          }
          return filtered;
        }
      }
    }
  } catch {}
  return DEFAULT_PINNED_IDS;
}

export default function Sidebar({
  tab,
  setTab,
  listCount,
  prestamosActivosCount,
  collapsed,
  onToggleCollapsed,
  isOwner = false,
}) {
  const [expandedId, setExpandedId] = useState(null);
  const [pinnedIds, setPinnedIds] = useState(loadPinnedIds);
  const [moreOpen, setMoreOpen] = useState(false);
  const [morePos, setMorePos] = useState({ top: 120, left: 252 });
  const [ctxMenu, setCtxMenu] = useState(null); // { item, pinned, x, y }
  const moreBtnRef = useRef(null);
  const morePopRef = useRef(null);
  const ctxRef = useRef(null);

  const badgeCounts = { "ordenes-compra": listCount, prestamos: prestamosActivosCount };

  const availableItems = useMemo(
    () => ALL_NAV_ITEMS.filter((item) => isOwner || item.id !== "compras"),
    [isOwner]
  );

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const pinnedItems = useMemo(
    () => availableItems.filter((item) => pinnedSet.has(item.id)),
    [availableItems, pinnedSet]
  );

  const unpinnedItems = useMemo(
    () => availableItems.filter((item) => !pinnedSet.has(item.id)),
    [availableItems, pinnedSet]
  );

  const isCustomPinned = useMemo(() => {
    if (pinnedIds.length !== DEFAULT_PINNED_IDS.length) return true;
    return DEFAULT_PINNED_IDS.some((id) => !pinnedSet.has(id));
  }, [pinnedIds, pinnedSet]);

  const updatePinned = (nextIds) => {
    setPinnedIds(nextIds);
    try {
      localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(nextIds));
    } catch {}
  };

  const pinItem = (id) => {
    if (pinnedSet.has(id)) return;
    updatePinned([...pinnedIds, id]);
  };

  const unpinItem = (id) => {
    if (pinnedItems.length <= 1) return;
    if (expandedId === id) setExpandedId(null);
    updatePinned(pinnedIds.filter((pid) => pid !== id));
  };

  const resetPinned = () => {
    updatePinned(DEFAULT_PINNED_IDS);
  };

  const itemMatchesTab = (item) =>
    tab === item.id ||
    (item.defaultTab && tab === item.defaultTab) ||
    Boolean(item.children && item.children.some((c) => c.id === tab));

  const unpinnedActive = useMemo(
    () => unpinnedItems.some((item) => itemMatchesTab(item)),
    [unpinnedItems, tab]
  );

  const unpinnedBadgeTotal = useMemo(
    () =>
      unpinnedItems.reduce((sum, item) => {
        const sub = item.children
          ? item.children.reduce((s, c) => s + (badgeCounts[c.id] || 0), 0)
          : 0;
        return sum + (badgeCounts[item.id] ?? sub);
      }, 0),
    [unpinnedItems, listCount, prestamosActivosCount]
  );

  const toggleMorePopover = () => {
    if (moreOpen) {
      setMoreOpen(false);
      return;
    }
    const rect = moreBtnRef.current?.getBoundingClientRect();
    if (rect) {
      const popH = 260;
      const top = Math.max(12, Math.min(rect.top - 40, window.innerHeight - popH - 12));
      const left = Math.min(rect.right + 10, window.innerWidth - 332);
      setMorePos({ top, left });
    }
    setMoreOpen(true);
  };

  useEffect(() => {
    if (!moreOpen && !ctxMenu) return;
    const onPointerDown = (e) => {
      if (moreOpen) {
        if (
          !morePopRef.current?.contains(e.target) &&
          !moreBtnRef.current?.contains(e.target)
        ) {
          setMoreOpen(false);
        }
      }
      if (ctxMenu && !ctxRef.current?.contains(e.target)) {
        setCtxMenu(null);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        setCtxMenu(null);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [moreOpen, ctxMenu]);

  const openCtxMenu = (e, item, pinned) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(e.clientX, window.innerWidth - 185);
    const y = Math.min(e.clientY, window.innerHeight - 100);
    setCtxMenu({ item, pinned, x, y });
  };

  return (
    <nav className={`despensa-sidebar${collapsed ? " despensa-sidebar--collapsed" : ""}`}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: collapsed ? "center" : "flex-start",
          padding: collapsed ? "0 0 1.1rem" : "0 2px 1.1rem",
        }}
      >
        <button
          type="button"
          onClick={onToggleCollapsed}
          title={collapsed ? "Desplegar menú" : "Colapsar menú"}
          aria-label={collapsed ? "Desplegar menú" : "Colapsar menú"}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 9,
            background: "none",
            border: "none",
            padding: collapsed ? 4 : "4px 6px",
            margin: collapsed ? 0 : "-4px -6px",
            borderRadius: 8,
            cursor: "pointer",
            textAlign: "left",
            transition: "opacity 0.15s ease, transform 0.1s ease",
          }}
          className="hover:opacity-80 active:scale-95"
        >
          <SmartFinanceMark size={28} />
          {!collapsed && (
            <span
              className="despensa-tab-font"
              style={{ fontSize: 16.5, fontWeight: 700, letterSpacing: "-0.02em", color: "var(--ink)" }}
            >
              Smart<span style={{ color: "var(--sage)" }}>Finance</span>
            </span>
          )}
        </button>
      </div>

      <div className="despensa-navlist">
        {pinnedItems.map((item) => {
          const Icon = item.icon;
          const itemHasChildren = item.children && item.children.length > 0;
          const hasChildren = !collapsed && itemHasChildren;
          const expanded = hasChildren && expandedId === item.id;
          const childMatchesTab = itemHasChildren && item.children.some((c) => c.id === tab);
          const active =
            tab === item.id ||
            (item.defaultTab && tab === item.defaultTab && !item.groupOnly) ||
            (!expanded && childMatchesTab);
          const childrenCount = itemHasChildren
            ? item.children.reduce((s, c) => s + (badgeCounts[c.id] || 0), 0)
            : undefined;
          const count = badgeCounts[item.id] ?? childrenCount;
          const canUnpin = pinnedItems.length > 1;

          const handleParentClick = () => {
            if (item.groupOnly) {
              if (collapsed) {
                if (item.defaultTab) setTab(item.defaultTab);
              } else {
                setExpandedId(expanded ? null : item.id);
              }
              return;
            }
            setTab(item.defaultTab || item.id);
          };

          return (
            <div key={item.id} className="despensa-navitem-wrap">
              <button
                type="button"
                onClick={handleParentClick}
                onDoubleClick={hasChildren && !item.groupOnly ? () => setExpandedId(expanded ? null : item.id) : undefined}
                onContextMenu={(e) => openCtxMenu(e, item, true)}
                title={collapsed ? item.label : undefined}
                className={`despensa-tab-font despensa-navitem${active ? " is-active" : ""}`}
                style={{
                  color: active ? "var(--sage)" : "var(--ink-soft)",
                  justifyContent: collapsed ? "center" : "flex-start",
                  paddingRight: !collapsed && canUnpin ? (hasChildren ? 46 : 30) : undefined,
                }}
              >
                <Icon size={18} active={active} />
                {!collapsed && (
                  <span
                    className="despensa-navlabel"
                    style={{ fontWeight: active ? 700 : 500 }}
                  >
                    {item.label}
                  </span>
                )}
                {!collapsed && count > 0 && (
                  <span
                    className="despensa-mono"
                    style={{
                      marginLeft: hasChildren ? 4 : "auto",
                      flexShrink: 0,
                      background: active ? "var(--sage)" : "var(--line)",
                      color: active ? "#fff" : "var(--ink)",
                      borderRadius: 10,
                      fontSize: 11,
                      padding: "1px 6px",
                    }}
                  >
                    {count}
                  </span>
                )}
                {collapsed && count > 0 && (
                  <span
                    style={{
                      position: "absolute",
                      top: 4,
                      right: 4,
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: "var(--stamp)",
                    }}
                  />
                )}
                {hasChildren && (
                  <span
                    className="despensa-navchevron"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpandedId(expanded ? null : item.id);
                    }}
                    style={{
                      position: "absolute",
                      right: 8,
                      top: "50%",
                      transform: "translateY(-50%)",
                      display: "flex",
                      color: "var(--ink-soft)",
                    }}
                  >
                    {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </span>
                )}
              </button>

              {canUnpin && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    unpinItem(item.id);
                  }}
                  title="Quitar pin"
                  aria-label={`Quitar pin de ${item.label}`}
                  className={`despensa-nav-pin-btn${!collapsed && hasChildren ? " despensa-nav-pin-btn--offset" : ""}`}
                >
                  <X size={11} />
                </button>
              )}

              {expanded && (
                <div className="despensa-submenu" style={{ display: "flex", flexDirection: "column", gap: 1, marginTop: 1 }}>
                  {item.children.map((child) => {
                    const childActive = tab === child.id;
                    const childCount = badgeCounts[child.id];
                    return (
                      <button
                        key={child.id}
                        type="button"
                        onClick={() => setTab(child.id)}
                        className={`despensa-tab-font despensa-navitem${childActive ? " is-active" : ""}`}
                        style={{
                          color: childActive ? "var(--sage)" : "var(--ink-soft)",
                          justifyContent: "flex-start",
                          paddingLeft: 30,
                          fontSize: 12.5,
                        }}
                      >
                        <span
                          style={{
                            width: childActive ? 6 : 4,
                            height: childActive ? 6 : 4,
                            borderRadius: "50%",
                            background: "currentColor",
                            flexShrink: 0,
                            transition: "all 0.15s ease",
                          }}
                        />
                        <span className="despensa-navlabel" style={{ fontWeight: childActive ? 700 : 400 }}>
                          {child.label}
                        </span>
                        {childCount > 0 && (
                          <span
                            className="despensa-mono"
                            style={{
                              marginLeft: "auto",
                              background: childActive ? "var(--sage)" : "var(--line)",
                              color: childActive ? "#fff" : "var(--ink)",
                              borderRadius: 10,
                              fontSize: 10.5,
                              padding: "1px 6px",
                            }}
                          >
                            {childCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {(unpinnedItems.length > 0 || isCustomPinned) && (
          <button
            ref={moreBtnRef}
            type="button"
            onClick={toggleMorePopover}
            title="Más opciones"
            aria-label="Más opciones"
            aria-expanded={moreOpen}
            className={`despensa-tab-font despensa-navitem${moreOpen || unpinnedActive ? " is-active" : ""}`}
            style={{
              marginTop: 4,
              color: moreOpen || unpinnedActive ? "var(--sage)" : "var(--ink-soft)",
              justifyContent: collapsed ? "center" : "flex-start",
            }}
          >
            <MoreHorizontal size={18} style={{ flexShrink: 0 }} />
            {!collapsed && (
              <span className="despensa-navlabel" style={{ fontWeight: moreOpen || unpinnedActive ? 700 : 500 }}>
                Más opciones
              </span>
            )}
            {!collapsed && unpinnedBadgeTotal > 0 && (
              <span
                className="despensa-mono"
                style={{
                  marginLeft: "auto",
                  background: "var(--line)",
                  color: "var(--ink)",
                  borderRadius: 10,
                  fontSize: 11,
                  padding: "1px 6px",
                }}
              >
                {unpinnedBadgeTotal}
              </span>
            )}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={onToggleCollapsed}
        className="despensa-collapse-btn"
        title={collapsed ? "Expandir menú lateral" : "Contraer menú lateral"}
        aria-label={collapsed ? "Expandir menú lateral" : "Contraer menú lateral"}
      >
        {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
        {!collapsed && <span>Contraer menú</span>}
      </button>

      {moreOpen &&
        createPortal(
          <div
            ref={morePopRef}
            className="despensa-more-popover"
            style={{ top: morePos.top, left: morePos.left }}
          >
            {unpinnedItems.length > 0 ? (
              <div className="despensa-more-grid">
                {unpinnedItems.map((item) => {
                  const Icon = item.icon;
                  const active = itemMatchesTab(item);
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setTab(item.defaultTab || item.id);
                        setMoreOpen(false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setTab(item.defaultTab || item.id);
                          setMoreOpen(false);
                        }
                      }}
                      onContextMenu={(e) => openCtxMenu(e, item, false)}
                      className={`despensa-more-tile${active ? " is-active" : ""}`}
                    >
                      <button
                        type="button"
                        className="despensa-more-tile-pin"
                        onClick={(e) => {
                          e.stopPropagation();
                          pinItem(item.id);
                        }}
                        title="Fijar en el menú"
                        aria-label={`Fijar ${item.label} en el menú`}
                      >
                        <Pin size={11} />
                      </button>
                      <Icon size={20} active={active} />
                      <span style={{ fontSize: 11.5, fontWeight: active ? 600 : 500, lineHeight: 1.2 }}>
                        {item.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: "var(--ink-soft)", textAlign: "center", padding: "10px 4px" }}>
                Todas las opciones están fijadas en el menú.
              </div>
            )}

            {isCustomPinned && (
              <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--line-soft)", display: "flex", justifyContent: "center" }}>
                <button
                  type="button"
                  onClick={() => {
                    resetPinned();
                    setMoreOpen(false);
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 11.5,
                    fontWeight: 500,
                    color: "var(--ink-soft)",
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    padding: "4px 8px",
                    borderRadius: 6,
                  }}
                >
                  <RotateCcw size={12} /> Restablecer menú
                </button>
              </div>
            )}
          </div>,
          document.body
        )}

      {ctxMenu &&
        createPortal(
          <div
            ref={ctxRef}
            className="despensa-nav-ctxmenu"
            style={{ top: ctxMenu.y, left: ctxMenu.x }}
          >
            {ctxMenu.pinned ? (
              <button
                type="button"
                className="despensa-nav-ctxbtn"
                disabled={pinnedItems.length <= 1}
                onClick={() => {
                  unpinItem(ctxMenu.item.id);
                  setCtxMenu(null);
                }}
              >
                <PinOff size={14} /> Quitar pin
              </button>
            ) : (
              <button
                type="button"
                className="despensa-nav-ctxbtn"
                onClick={() => {
                  pinItem(ctxMenu.item.id);
                  setCtxMenu(null);
                }}
              >
                <Pin size={14} /> Fijar en el menú
              </button>
            )}
            {isCustomPinned && (
              <button
                type="button"
                className="despensa-nav-ctxbtn"
                onClick={() => {
                  resetPinned();
                  setCtxMenu(null);
                }}
              >
                <RotateCcw size={14} /> Restablecer menú
              </button>
            )}
          </div>,
          document.body
        )}
    </nav>
  );
}
