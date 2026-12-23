import React, { useState } from "react";
import {
  ShoppingCart,
  CalendarDays,
  Car,
  Wallet,
  Banknote,
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  Home,
  Coins,
  HeartPulse,
  Bot,
  ChevronsLeft,
  ChevronsRight,
  BookUser,
  Gift,
  CheckSquare,
  Plane,
} from "lucide-react";
import { SmartFinanceMark } from "./SmartFinanceLogo.jsx";

const NAV_GROUPS = [
  {
    section: "Día a día",
    items: [
      { id: "inicio", label: "Inicio", icon: Home },
      { id: "movimientos", label: "Movimientos", icon: ArrowLeftRight },
      {
        id: "compras",
        label: "Compras",
        icon: ShoppingCart,
        children: [
          { id: "catalogo", label: "Catálogo" },
          { id: "ordenes-compra", label: "Órdenes de compra" },
          { id: "recetas", label: "Sugeridor de platos" },
        ],
      },
      { id: "calendario", label: "Calendario", icon: CalendarDays },
      { id: "checklist-pagos", label: "Checklist de pagos", icon: CheckSquare },
    ],
  },
  {
    section: "Dinero y planificación",
    items: [
      {
        id: "dinero-cuentas",
        label: "Finanzas",
        icon: Coins,
        children: [
          { id: "cuentas", label: "Cuentas" },
          { id: "ingresos", label: "Ingresos" },
          { id: "ahorro", label: "Ahorro" },
          { id: "inversion", label: "Inversión" },
        ],
      },
      {
        id: "presupuesto",
        defaultTab: "presupuesto-mensual",
        label: "Presupuesto",
        icon: Wallet,
        children: [
          { id: "presupuesto-metodologia", label: "Tipos de Presupuesto" },
          { id: "presupuesto-categoria-gasto", label: "Categoría de gasto" },
          { id: "presupuesto-flujo", label: "Ruta de flujo" },
        ],
      },
      {
        id: "deudas-pagos",
        label: "Deudas y Pagos fijos",
        icon: Banknote,
        children: [
          { id: "prestamos", label: "Préstamos" },
          { id: "tarjetas", label: "Tarjetas" },
          { id: "estrategia-deudas", label: "Estrategia de deudas" },
          { id: "membresias", label: "Membresías y suscripciones" },
          { id: "contratos", label: "Contratos" },
        ],
      },
    ],
  },
  {
    section: "Personal",
    items: [
      {
        id: "salud-grupo",
        defaultTab: "salud",
        groupOnly: true,
        label: "Salud",
        icon: HeartPulse,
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
        icon: Gift,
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
        icon: Plane,
        children: [
          { id: "vacaciones", label: "Vacaciones" },
          { id: "vuelos", label: "Consultar Vuelos" },
        ],
      },
    ],
  },
  {
    section: "Consulta",
    items: [
      {
        id: "patrimonio",
        defaultTab: "activos",
        groupOnly: true,
        label: "Patrimonio y Wallet",
        icon: Car,
        children: [
          { id: "activos", label: "Activos" },
          { id: "seguros", label: "Seguros" },
          { id: "renovaciones", label: "Renovaciones y Trámites" },
          { id: "wallet", label: "Wallet" },
        ],
      },
      {
        id: "directorio",
        defaultTab: "contactos",
        groupOnly: true,
        label: "Directorio",
        icon: BookUser,
        children: [
          { id: "contactos", label: "Contactos" },
          { id: "entidades", label: "Entidades" },
        ],
      },
      { id: "asistente", label: "Consultor Financiero", icon: Bot },
    ],
  },
];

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
  const badgeCounts = { "ordenes-compra": listCount, prestamos: prestamosActivosCount };

  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (!isOwner && item.id === "compras") return false;
      return true;
    }),
  })).filter((group) => group.items.length > 0);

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
        {groups.map((group, groupIdx) => (
          <div
            key={group.section}
            style={{
              marginTop: groupIdx === 0 ? 0 : collapsed ? 10 : 12,
              paddingTop: groupIdx === 0 ? 0 : collapsed ? 8 : 0,
              borderTop: collapsed && groupIdx > 0 ? "1px solid var(--line-soft)" : "none",
            }}
          >
            {!collapsed && (
              <div
                className="despensa-tab-font"
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "var(--ink-soft)",
                  opacity: 0.72,
                  padding: "2px 10px 4px",
                  userSelect: "none",
                }}
              >
                {group.section}
              </div>
            )}

            {group.items.map((item) => {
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
                <div key={item.id}>
                  <button
                    type="button"
                    onClick={handleParentClick}
                    onDoubleClick={hasChildren && !item.groupOnly ? () => setExpandedId(expanded ? null : item.id) : undefined}
                    title={
                      collapsed
                        ? item.label
                        : hasChildren && !item.groupOnly
                        ? `${item.label} (doble clic para ver subcategorías)`
                        : undefined
                    }
                    className={`despensa-tab-font despensa-navitem${active ? " is-active" : ""}`}
                    style={{
                      background: "transparent",
                      color: active ? "var(--sage)" : "var(--ink)",
                      justifyContent: collapsed ? "center" : "flex-start",
                    }}
                  >
                    <Icon
                      size={16}
                      strokeWidth={active ? 2.25 : 1.9}
                      style={{ flexShrink: 0, fill: "none" }}
                    />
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
                          marginLeft: hasChildren ? 6 : "auto",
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
                          marginLeft: !collapsed && count > 0 ? 4 : "auto",
                          flexShrink: 0,
                          display: "flex",
                          color: "var(--ink-soft)",
                        }}
                      >
                        {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      </span>
                    )}
                  </button>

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
                              background: "transparent",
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
                                boxShadow: childActive ? "0 0 6px rgba(16, 185, 129, 0.6)" : "none",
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
          </div>
        ))}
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
    </nav>
  );
}
