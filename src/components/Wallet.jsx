import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CreditCard,
  ExternalLink,
  Image as ImageIcon,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { CardVisual } from "./Tarjetas.jsx";
import { MembershipCard } from "./Membresias.jsx";
import SeguroSaludCard from "./SeguroSaludCard.jsx";
import { SeguroCarnetFotoModal } from "./SeguroCarnetFotoModal.jsx";

const MAX_VISIBLE_STACK = 6;
const PEEK_STEP = 50;
const COLLAPSED_PEEK_STEP = 12;
const SWIPE_THRESHOLD = 54;
const TAP_THRESHOLD = 8;

function formatMoney(value, prefix = "RD$") {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return `${prefix} ${num.toLocaleString("es", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = String(dateStr).split("-");
  return y && m && d ? `${d}/${m}/${y}` : dateStr;
}

function getItemKey(item) {
  return `${item._tipo}:${item.id}`;
}

function getItemTitle(item) {
  if (!item) return "";
  if (item._tipo === "seguro") return item.arsNombre || item.nombre || "Seguro";
  return item.nombre || "Tarjeta";
}

function getItemSubtitle(item) {
  if (!item) return "";
  if (item._tipo === "tarjeta") {
    const parts = [
      item.entidadName,
      item.tipoTarjeta || "Crédito",
      item.ultimos4 ? `•••• ${item.ultimos4}` : null,
    ].filter(Boolean);
    return parts.join(" · ");
  }
  if (item._tipo === "seguro") {
    const parts = [
      item.entidadName && item.entidadName !== item.arsNombre ? item.entidadName : null,
      item.planNombre || item.tipo,
      item.numeroPoliza ? `Póliza ${item.numeroPoliza}` : null,
      item.numeroAfiliado ? `Afiliado ${item.numeroAfiliado}` : null,
    ].filter(Boolean);
    return parts.join(" · ") || "Seguro activo";
  }
  const parts = [
    item.nivel || "Membresía",
    item.fechaExpiracion ? `Vence ${formatDateDisplay(item.fechaExpiracion)}` : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

function getItemBadgeColor(item) {
  if (!item) return "#475569";
  if (item._tipo === "tarjeta") return "#2563eb";
  if (item._tipo === "seguro") return "#2f9e5b";
  return "#b4832c";
}

function renderWalletCardVisual(item, entidades) {
  if (item._tipo === "tarjeta") {
    return <CardVisual tarjeta={item} entidades={entidades} />;
  }
  if (item._tipo === "seguro") {
    const fotoCarnet = item.carnetFotoFrente || item.carnetFotoReverso;
    if (fotoCarnet && (item.tipo !== "Salud" || !item.arsNombre)) {
      return (
        <div className="despensa-apple-wallet-photo-card">
          <img
            src={fotoCarnet}
            alt={item.nombre || "Carnet de seguro"}
            draggable={false}
            referrerPolicy="no-referrer"
          />
          <div className="despensa-apple-wallet-photo-scrim">
            <span className="despensa-apple-wallet-photo-title">
              {item.nombre || "Carnet de seguro"}
            </span>
            {item.entidadName && (
              <span className="despensa-apple-wallet-photo-sub">{item.entidadName}</span>
            )}
          </div>
        </div>
      );
    }
    return <SeguroSaludCard seguro={item} compact />;
  }
  return <MembershipCard membresia={item} />;
}

function WalletCardDetails({ item, onNavigate, onOpenCarnet }) {
  if (!item) return null;

  const targetTab =
    item._tipo === "tarjeta"
      ? "tarjetas"
      : item._tipo === "seguro"
        ? "seguros"
        : "membresias";

  const targetLabel =
    item._tipo === "tarjeta"
      ? "Abrir en Tarjetas"
      : item._tipo === "seguro"
        ? "Abrir en Seguros"
        : "Abrir en Membresías";

  const hasCarnetPhoto =
    item._tipo === "seguro" && Boolean(item.carnetFotoFrente || item.carnetFotoReverso);

  const rows = [];

  if (item._tipo === "tarjeta") {
    if (item.entidadName) rows.push({ label: "Entidad", value: item.entidadName });
    if (item.ultimos4) rows.push({ label: "Terminación", value: `•••• ${item.ultimos4}`, mono: true });
    if (item.saldoActual != null) {
      rows.push({ label: "Saldo actual", value: formatMoney(item.saldoActual, "RD$"), mono: true });
    }
    if (item.tieneMonedaSecundaria && item.saldoActualUSD != null) {
      rows.push({ label: "Saldo USD", value: formatMoney(item.saldoActualUSD, "US$"), mono: true });
    }
    if (item.limite != null && Number(item.limite) > 0) {
      rows.push({ label: "Límite", value: formatMoney(item.limite, "RD$"), mono: true });
    }
    if (item.diaCorte || item.diaPago) {
      const cortePago = [
        item.diaCorte ? `Corte día ${item.diaCorte}` : null,
        item.diaPago ? `Pago día ${item.diaPago}` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      rows.push({ label: "Fechas", value: cortePago });
    }
  } else if (item._tipo === "seguro") {
    if (item.entidadName || item.arsNombre) {
      rows.push({ label: "Aseguradora", value: item.entidadName || item.arsNombre });
    }
    if (item.planNombre || item.tipo) {
      rows.push({ label: "Plan / Tipo", value: item.planNombre || item.tipo });
    }
    if (item.numeroPoliza) {
      rows.push({ label: "Póliza", value: item.numeroPoliza, mono: true });
    }
    if (item.numeroAfiliado) {
      rows.push({ label: "Afiliado", value: item.numeroAfiliado, mono: true });
    }
    if (item.activoNombre) {
      rows.push({ label: "Bien asegurado", value: item.activoNombre });
    }
    if (item.fechaVencimiento) {
      rows.push({ label: "Vigencia", value: formatDateDisplay(item.fechaVencimiento), mono: true });
    }
  } else {
    if (item.nivel) rows.push({ label: "Nivel", value: item.nivel });
    if (item.codigo || item.numeroMembresia) {
      rows.push({ label: "Código", value: item.codigo || item.numeroMembresia, mono: true });
    }
    if (item.fechaExpiracion) {
      rows.push({ label: "Expiración", value: formatDateDisplay(item.fechaExpiracion), mono: true });
    }
    if (item.costo != null && Number(item.costo) > 0) {
      rows.push({ label: "Costo", value: formatMoney(item.costo, "RD$"), mono: true });
    }
  }

  return (
    <div className="despensa-apple-wallet-detail-panel">
      <div className="despensa-apple-wallet-detail-head">
        <div className="despensa-apple-wallet-detail-title-group">
          <div className="despensa-apple-wallet-detail-title">{getItemTitle(item)}</div>
          <div className="despensa-apple-wallet-detail-sub">{getItemSubtitle(item)}</div>
        </div>
      </div>

      {rows.length > 0 && (
        <div className="despensa-apple-wallet-detail-rows">
          {rows.map((r) => (
            <div key={r.label} className="despensa-apple-wallet-detail-row">
              <span className="despensa-apple-wallet-detail-label">{r.label}</span>
              <span
                className={`despensa-apple-wallet-detail-val${r.mono ? " despensa-mono" : ""}`}
              >
                {r.value}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="despensa-apple-wallet-detail-actions">
        {hasCarnetPhoto && (
          <button
            type="button"
            className="despensa-apple-wallet-action-btn despensa-apple-wallet-action-btn--secondary"
            onClick={() => onOpenCarnet?.(item)}
          >
            <ImageIcon size={15} />
            <span>Ver carnet</span>
          </button>
        )}
        {onNavigate && (
          <button
            type="button"
            className="despensa-apple-wallet-action-btn despensa-apple-wallet-action-btn--primary"
            onClick={() => onNavigate(targetTab)}
          >
            <span>{targetLabel}</span>
            <ExternalLink size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

export default function Wallet({ tarjetas, membresias, seguros, entidades = [], onNavigate }) {
  const [filtro, setFiltro] = useState("todas");
  const [busquedaOpen, setBusquedaOpen] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState(null);
  const [carnetModalSeguro, setCarnetModalSeguro] = useState(null);

  // Estado de orden y arrastre de la pila estilo Apple Wallet
  const [orden, setOrden] = useState([]);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [transitionPhase, setTransitionPhase] = useState(null); // "next" | "prev" | null

  const deckRef = useRef(null);
  const addMenuRef = useRef(null);
  const searchInputRef = useRef(null);
  const pointerStartY = useRef(0);
  const pointerMoved = useRef(false);
  const pointerTargetKey = useRef(null);
  const dragPointerId = useRef(null);
  const wheelCooldownRef = useRef(0);
  const animTimerRef = useRef(null);
  const [deckWidth, setDeckWidth] = useState(356);

  // Mide el ancho real del escenario para calcular la altura exacta 1.586:1 de las tarjetas
  useEffect(() => {
    const el = deckRef.current;
    if (!el) return undefined;
    const updateWidth = () => {
      if (el.clientWidth > 0) setDeckWidth(el.clientWidth);
    };
    updateWidth();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, [orden.length]);

  // Bloquea el gesto nativo de pull-to-refresh del navegador mientras la Wallet está abierta
  useEffect(() => {
    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    const prevHtmlOverscroll = htmlEl.style.overscrollBehaviorY;
    const prevBodyOverscroll = bodyEl.style.overscrollBehaviorY;
    htmlEl.style.overscrollBehaviorY = "none";
    bodyEl.style.overscrollBehaviorY = "none";
    return () => {
      htmlEl.style.overscrollBehaviorY = prevHtmlOverscroll;
      bodyEl.style.overscrollBehaviorY = prevBodyOverscroll;
    };
  }, []);

  // Cierra el menú "+" al tocar fuera
  useEffect(() => {
    if (!addMenuOpen) return undefined;
    const onOutside = (ev) => {
      if (addMenuRef.current && !addMenuRef.current.contains(ev.target)) {
        setAddMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onOutside);
    return () => document.removeEventListener("pointerdown", onOutside);
  }, [addMenuOpen]);

  // Enfoca el input al abrir búsqueda
  useEffect(() => {
    if (busquedaOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setBusqueda("");
    }
  }, [busquedaOpen]);

  // Limpia timers en unmount
  useEffect(() => {
    return () => {
      if (animTimerRef.current) clearTimeout(animTimerRef.current);
    };
  }, []);

  const counts = useMemo(() => {
    const t = (tarjetas || []).filter((x) => x.estado === "Activa").length;
    const s = (seguros || []).filter(
      (x) =>
        x.estado === "Activo" &&
        (x.tipo === "Salud" || Boolean(x.carnetFotoFrente || x.carnetFotoReverso))
    ).length;
    const m = (membresias || []).filter((x) => x.estado === "Activa").length;
    return { todas: t + s + m, tarjetas: t, seguros: s, membresias: m };
  }, [tarjetas, seguros, membresias]);

  const items = useMemo(() => {
    const t = (tarjetas || [])
      .filter((x) => x.estado === "Activa")
      .map((x) => ({ ...x, _tipo: "tarjeta" }));
    const s = (seguros || [])
      .filter(
        (x) =>
          x.estado === "Activo" &&
          (x.tipo === "Salud" || Boolean(x.carnetFotoFrente || x.carnetFotoReverso))
      )
      .map((x) => ({ ...x, _tipo: "seguro" }));
    const m = (membresias || [])
      .filter((x) => x.estado === "Activa")
      .map((x) => ({ ...x, _tipo: "membresia" }));

    let base;
    if (filtro === "tarjetas") base = t;
    else if (filtro === "seguros") base = s;
    else if (filtro === "membresias") base = m;
    else base = [...m, ...s, ...t]; // Tarjetas al frente por defecto, como Apple Wallet

    const q = busqueda.trim().toLowerCase();
    if (!q) return base;
    return base.filter((item) => {
      const haystack = [
        item.nombre,
        item.entidadName,
        item.arsNombre,
        item.planNombre,
        item.ultimos4,
        item.tipoTarjeta,
        item.nivel,
        item.activoNombre,
        item.numeroPoliza,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [tarjetas, membresias, seguros, filtro, busqueda]);

  // Mantiene el orden actual cuando llegan actualizaciones de datos
  useEffect(() => {
    setOrden((prev) => {
      const porKey = new Map(items.map((item) => [getItemKey(item), item]));
      const conservadas = prev
        .filter((item) => porKey.has(getItemKey(item)))
        .map((item) => porKey.get(getItemKey(item)));
      const keysConservadas = new Set(conservadas.map(getItemKey));
      const nuevas = items.filter((item) => !keysConservadas.has(getItemKey(item)));
      return [...conservadas, ...nuevas];
    });
  }, [items]);

  // Si la tarjeta seleccionada desaparece al filtrar, vuelve al modo pila
  useEffect(() => {
    if (selectedKey && !orden.some((it) => getItemKey(it) === selectedKey)) {
      setSelectedKey(null);
    }
  }, [orden, selectedKey]);

  const frontItem = orden.length > 0 ? orden[orden.length - 1] : null;
  const focusedItem = useMemo(
    () => (selectedKey ? orden.find((it) => getItemKey(it) === selectedKey) || null : null),
    [orden, selectedKey]
  );
  const activeInspectorItem = focusedItem || frontItem;

  const visibleStack = useMemo(() => {
    if (orden.length <= MAX_VISIBLE_STACK) return orden;
    return orden.slice(-MAX_VISIBLE_STACK);
  }, [orden]);

  const cycleNext = () => {
    if (orden.length <= 1 || transitionPhase) return;
    setTransitionPhase("next");
    setDragY(135);
    animTimerRef.current = setTimeout(() => {
      setOrden((prev) => {
        if (prev.length <= 1) return prev;
        return [prev[prev.length - 1], ...prev.slice(0, -1)];
      });
      setDragY(0);
      setTransitionPhase(null);
    }, 185);
  };

  const cyclePrev = () => {
    if (orden.length <= 1 || transitionPhase) return;
    setTransitionPhase("prev");
    setDragY(-72);
    animTimerRef.current = setTimeout(() => {
      setOrden((prev) => {
        if (prev.length <= 1) return prev;
        return [...prev.slice(1), prev[0]];
      });
      setDragY(0);
      setTransitionPhase(null);
    }, 175);
  };

  const bringToFrontAndFocus = (key) => {
    setOrden((prev) => {
      const idx = prev.findIndex((it) => getItemKey(it) === key);
      if (idx === -1) return prev;
      const chosen = prev[idx];
      const others = [...prev.slice(0, idx), ...prev.slice(idx + 1)];
      return [...others, chosen];
    });
    setSelectedKey(key);
    setDragY(0);
  };

  // Previene touchmove nativo (pull-to-refresh / rebote de página) y habilita rueda sobre la pila
  useEffect(() => {
    const el = deckRef.current;
    if (!el) return undefined;

    const onTouchMove = (ev) => {
      if (ev.cancelable) ev.preventDefault();
    };

    const onWheel = (ev) => {
      if (selectedKey) return;
      if (orden.length <= 1) return;
      if (Math.abs(ev.deltaY) < 22) return;
      ev.preventDefault();
      const now = Date.now();
      if (now - wheelCooldownRef.current < 260) return;
      wheelCooldownRef.current = now;
      if (ev.deltaY > 0) cycleNext();
      else cyclePrev();
    };

    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("wheel", onWheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orden.length, selectedKey, transitionPhase]);

  const handleDeckPointerDown = (e) => {
    if (transitionPhase) return;
    if (e.target.closest?.("button[data-wallet-control]")) return;
    const slotEl = e.target.closest?.("[data-card-key]");
    pointerTargetKey.current = slotEl ? slotEl.getAttribute("data-card-key") : null;
    pointerStartY.current = e.clientY;
    pointerMoved.current = false;
    dragPointerId.current = e.pointerId;
    setDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleDeckPointerMove = (e) => {
    if (!dragging || dragPointerId.current !== e.pointerId) return;
    const delta = e.clientY - pointerStartY.current;
    if (Math.abs(delta) > TAP_THRESHOLD) {
      pointerMoved.current = true;
    }
    if (selectedKey) {
      // En modo enfocado: arrastrar hacia abajo devuelve suavemente la tarjeta a la pila
      setDragY(delta > 0 ? Math.min(delta, 160) : Math.max(delta * 0.18, -28));
    } else {
      // En modo pila: resistencia elástica en ambos sentidos
      const damped =
        delta >= 0
          ? Math.min(delta * 0.92, 175)
          : Math.max(delta * 0.48, -95);
      setDragY(damped);
    }
  };

  const finishDeckDrag = () => {
    if (!dragging) return;
    setDragging(false);
    dragPointerId.current = null;
    const tappedKey = pointerTargetKey.current;
    pointerTargetKey.current = null;

    if (!pointerMoved.current) {
      setDragY(0);
      if (tappedKey) {
        if (selectedKey === tappedKey) {
          // Si ya está enfocada y es carnet con foto, abrir visor 3D
          const found = orden.find((it) => getItemKey(it) === tappedKey);
          if (found?._tipo === "seguro" && (found.carnetFotoFrente || found.carnetFotoReverso)) {
            setCarnetModalSeguro(found);
          }
        } else {
          setSelectedKey(tappedKey);
        }
      }
      return;
    }

    if (selectedKey) {
      if (dragY >= SWIPE_THRESHOLD) {
        setSelectedKey(null);
      }
      setDragY(0);
      return;
    }

    if (dragY >= SWIPE_THRESHOLD && orden.length > 1) {
      cycleNext();
    } else if (dragY <= -SWIPE_THRESHOLD && orden.length > 1) {
      cyclePrev();
    } else {
      setDragY(0);
    }
  };

  // Cálculo de altura dinámica exacta 1.586:1 para evitar recortes o superposiciones
  const cardApproxHeight = Math.max(185, Math.round(deckWidth / 1.586));
  const stackHeight = selectedKey
    ? cardApproxHeight + 12
    : cardApproxHeight + Math.max(0, visibleStack.length - 1) * PEEK_STEP + 10;

  const otherCardsCollapsed = useMemo(() => {
    if (!selectedKey) return [];
    return orden.filter((it) => getItemKey(it) !== selectedKey).slice(-4);
  }, [orden, selectedKey]);

  const frontIndexInAll = useMemo(() => {
    if (!activeInspectorItem || items.length === 0) return 0;
    const idx = items.findIndex((it) => getItemKey(it) === getItemKey(activeInspectorItem));
    return idx >= 0 ? idx + 1 : 1;
  }, [items, activeInspectorItem]);

  return (
    <div
      className="despensa-apple-wallet"
      data-no-pull-refresh="true"
    >
      <div className="despensa-apple-wallet-layout">
        {/* Columna principal: escenario Apple Wallet */}
        <section
          className={`despensa-apple-wallet-stage${selectedKey ? " is-focused" : ""}`}
          aria-label="Billetera de tarjetas"
        >
          {/* Header estilo Apple Wallet */}
          <header className="despensa-apple-wallet-topbar">
            {selectedKey ? (
              <>
                <button
                  type="button"
                  className="despensa-apple-wallet-done-btn"
                  onClick={() => setSelectedKey(null)}
                >
                  Listo
                </button>
                <div className="despensa-apple-wallet-topbar-actions">
                  {focusedItem?._tipo === "seguro" &&
                    (focusedItem.carnetFotoFrente || focusedItem.carnetFotoReverso) && (
                      <button
                        type="button"
                        className="despensa-apple-wallet-circle-btn"
                        onClick={() => setCarnetModalSeguro(focusedItem)}
                        title="Ver carnet frente y reverso"
                        aria-label="Ver carnet frente y reverso"
                      >
                        <ImageIcon size={17} />
                      </button>
                    )}
                  {onNavigate && focusedItem && (
                    <button
                      type="button"
                      className="despensa-apple-wallet-done-btn despensa-apple-wallet-done-btn--subtle"
                      onClick={() => {
                        if (focusedItem._tipo === "tarjeta") onNavigate("tarjetas");
                        else if (focusedItem._tipo === "seguro") onNavigate("seguros");
                        else onNavigate("membresias");
                      }}
                    >
                      Detalle
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="despensa-apple-wallet-brand">
                  <h2 className="despensa-apple-wallet-title">Wallet</h2>
                </div>

                <div className="despensa-apple-wallet-topbar-actions">
                  <div className="despensa-apple-wallet-add-wrap" ref={addMenuRef}>
                    <button
                      type="button"
                      className="despensa-apple-wallet-circle-btn"
                      onClick={() => setAddMenuOpen((v) => !v)}
                      title="Agregar a Wallet"
                      aria-label="Agregar tarjeta, seguro o membresía"
                      aria-expanded={addMenuOpen}
                    >
                      <Plus size={19} strokeWidth={2.2} />
                    </button>
                    {addMenuOpen && (
                      <div className="despensa-apple-wallet-add-menu" role="menu">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAddMenuOpen(false);
                            onNavigate?.("tarjetas");
                          }}
                        >
                          <CreditCard size={15} />
                          <span>Tarjeta bancaria</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAddMenuOpen(false);
                            onNavigate?.("seguros");
                          }}
                        >
                          <ShieldCheck size={15} />
                          <span>Seguro / Carnet</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAddMenuOpen(false);
                            onNavigate?.("membresias");
                          }}
                        >
                          <Sparkles size={15} />
                          <span>Membresía</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className={`despensa-apple-wallet-circle-btn${busquedaOpen ? " is-active" : ""}`}
                    onClick={() => setBusquedaOpen((v) => !v)}
                    title="Buscar en Wallet"
                    aria-label="Buscar en Wallet"
                  >
                    {busquedaOpen ? <X size={17} /> : <Search size={17} />}
                  </button>
                </div>
              </>
            )}
          </header>

          {/* Barra de búsqueda rápida (cuando se activa con la lupa) */}
          {busquedaOpen && !selectedKey && (
            <div className="despensa-apple-wallet-searchbar">
              <Search size={15} className="despensa-apple-wallet-search-icon" />
              <input
                ref={searchInputRef}
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por banco, últimos 4, seguro..."
                className="despensa-apple-wallet-search-input"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda("")}
                  className="despensa-apple-wallet-search-clear"
                  aria-label="Limpiar búsqueda"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          )}

          {/* Filtros segmentados (ocultos en modo enfocado para look Apple Wallet limpio) */}
          {!selectedKey && (
            <div className="despensa-apple-wallet-segments" role="tablist" aria-label="Filtrar billetera">
              {[
                { id: "todas", label: "Todas", count: counts.todas },
                { id: "tarjetas", label: "Tarjetas", count: counts.tarjetas },
                { id: "seguros", label: "Seguros", count: counts.seguros },
                { id: "membresias", label: "Membresías", count: counts.membresias },
              ].map((f) => {
                const active = filtro === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`despensa-apple-wallet-seg-btn${active ? " is-active" : ""}`}
                    onClick={() => {
                      setFiltro(f.id);
                      setSelectedKey(null);
                    }}
                  >
                    <span>{f.label}</span>
                    {f.count > 0 && (
                      <span className="despensa-apple-wallet-seg-count despensa-mono">
                        {f.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Escenario de pila Apple Wallet */}
          {orden.length === 0 ? (
            <div className="despensa-apple-wallet-empty">
              <CreditCard size={28} strokeWidth={1.6} />
              <div className="despensa-apple-wallet-empty-title">
                {busqueda.trim()
                  ? "No se encontraron coincidencias"
                  : "Tu Wallet está vacía"}
              </div>
              <div className="despensa-apple-wallet-empty-sub">
                {busqueda.trim()
                  ? "Prueba con otro banco, aseguradora o los últimos 4 dígitos."
                  : "Agrega tus tarjetas bancarias, carnets de seguro o membresías para llevarlas aquí."}
              </div>
            </div>
          ) : (
            <>
              <div
                ref={deckRef}
                data-no-pull-refresh="true"
                className={`despensa-apple-wallet-deck${dragging ? " is-dragging" : ""}`}
                style={{ height: stackHeight }}
                onPointerDown={handleDeckPointerDown}
                onPointerMove={handleDeckPointerMove}
                onPointerUp={finishDeckDrag}
                onPointerCancel={finishDeckDrag}
              >
                {selectedKey && focusedItem ? (
                  <div
                    key={getItemKey(focusedItem)}
                    data-card-key={getItemKey(focusedItem)}
                    className="despensa-apple-wallet-card-slot is-focused-card"
                    style={{
                      transform: `translate3d(0, ${dragY}px, 0) scale(${1 - Math.max(0, dragY) / 1400})`,
                      transition: dragging
                        ? "none"
                        : "transform 0.34s cubic-bezier(0.22, 1, 0.36, 1)",
                      zIndex: 40,
                    }}
                  >
                    <div className="despensa-apple-wallet-card-shell">
                      {renderWalletCardVisual(focusedItem, entidades)}
                    </div>
                  </div>
                ) : (
                  visibleStack.map((item, idx) => {
                    const key = getItemKey(item);
                    const total = visibleStack.length;
                    const isFront = idx === total - 1;
                    const depthFromFront = total - 1 - idx;

                    let translateY = idx * PEEK_STEP;
                    let scale = 1 - depthFromFront * 0.012;
                    let opacity = 1;

                    if (isFront) {
                      if (dragY > 0) {
                        translateY += dragY;
                        opacity = Math.max(0.25, 1 - dragY / 220);
                      } else if (dragY < 0) {
                        translateY += dragY * 0.35;
                      }
                    } else {
                      // Las tarjetas detrás se abren sutilmente al arrastrar
                      if (dragY > 0) {
                        const progress = Math.min(dragY / 110, 1);
                        translateY += progress * (PEEK_STEP * 0.32);
                        scale = Math.min(1, scale + progress * 0.012);
                      } else if (dragY < 0 && idx === 0) {
                        translateY += dragY * 0.55;
                      }
                    }

                    return (
                      <div
                        key={key}
                        data-card-key={key}
                        role="button"
                        tabIndex={0}
                        aria-label={`Abrir ${getItemTitle(item)}`}
                        className={`despensa-apple-wallet-card-slot${isFront ? " is-front" : " is-peeking"}`}
                        style={{
                          transform: `translate3d(0, ${translateY}px, 0) scale(${scale})`,
                          opacity,
                          zIndex: idx + 1,
                          transition: dragging
                            ? "none"
                            : "transform 0.34s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease",
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedKey(key);
                          }
                        }}
                      >
                        <div className="despensa-apple-wallet-card-shell">
                          {renderWalletCardVisual(item, entidades)}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Detalle inline en modo enfocado (móvil y tablet) */}
              {selectedKey && focusedItem && (
                <div className="despensa-apple-wallet-mobile-detail">
                  <WalletCardDetails
                    item={focusedItem}
                    onNavigate={onNavigate}
                    onOpenCarnet={setCarnetModalSeguro}
                  />
                </div>
              )}

              {/* Mini-pila comprimida en el fondo al abrir una tarjeta (idéntico a iOS Apple Wallet) */}
              {selectedKey && otherCardsCollapsed.length > 0 && (
                <button
                  type="button"
                  className="despensa-apple-wallet-collapsed-dock"
                  onClick={() => setSelectedKey(null)}
                  aria-label="Volver a todas las tarjetas"
                  style={{
                    height: 62 + (otherCardsCollapsed.length - 1) * COLLAPSED_PEEK_STEP,
                  }}
                >
                  <div className="despensa-apple-wallet-collapsed-inner">
                    {otherCardsCollapsed.map((item, i) => (
                      <div
                        key={getItemKey(item)}
                        className="despensa-apple-wallet-collapsed-slice"
                        style={{
                          transform: `translate3d(0, ${i * COLLAPSED_PEEK_STEP}px, 0) scale(${1 - (otherCardsCollapsed.length - 1 - i) * 0.015})`,
                          zIndex: i + 1,
                        }}
                      >
                        <div className="despensa-apple-wallet-card-shell">
                          {renderWalletCardVisual(item, entidades)}
                        </div>
                      </div>
                    ))}
                  </div>
                </button>
              )}

              {/* Controles discretos de navegación debajo de la pila (modo stack) */}
              {!selectedKey && (
                <div className="despensa-apple-wallet-footer-bar">
                  <div className="despensa-apple-wallet-active-meta">
                    <span
                      className="despensa-apple-wallet-type-mark"
                      style={{ background: getItemBadgeColor(frontItem) }}
                      aria-hidden="true"
                    />
                    <span className="despensa-apple-wallet-active-name">
                      {getItemTitle(frontItem)}
                    </span>
                    <span className="despensa-apple-wallet-counter despensa-mono">
                      {frontIndexInAll} / {items.length}
                    </span>
                  </div>

                  {orden.length > 1 && (
                    <div className="despensa-apple-wallet-nav-arrows">
                      <button
                        type="button"
                        data-wallet-control="true"
                        className="despensa-apple-wallet-nav-btn"
                        onClick={cyclePrev}
                        title="Tarjeta anterior"
                        aria-label="Tarjeta anterior"
                      >
                        <ChevronUp size={16} />
                      </button>
                      <button
                        type="button"
                        data-wallet-control="true"
                        className="despensa-apple-wallet-nav-btn"
                        onClick={cycleNext}
                        title="Siguiente tarjeta"
                        aria-label="Siguiente tarjeta"
                      >
                        <ChevronDown size={16} />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {!selectedKey && (
                <p className="despensa-apple-wallet-hint">
                  Toca cualquier tarjeta para abrirla · Desliza arriba o abajo para cambiar
                </p>
              )}
            </>
          )}
        </section>

        {/* Columna derecha en escritorio: inspector de tarjeta + índice rápido */}
        <aside className="despensa-apple-wallet-desktop-aside" aria-label="Detalle de tarjeta">
          {activeInspectorItem ? (
            <WalletCardDetails
              item={activeInspectorItem}
              onNavigate={onNavigate}
              onOpenCarnet={setCarnetModalSeguro}
            />
          ) : (
            <div className="despensa-apple-wallet-detail-panel">
              <div className="despensa-apple-wallet-detail-sub">
                Selecciona una tarjeta de tu Wallet para ver sus datos.
              </div>
            </div>
          )}

          {items.length > 0 && (
            <div className="despensa-apple-wallet-index-panel">
              <div className="despensa-apple-wallet-index-head">
                <span>En tu billetera</span>
                <span className="despensa-mono">{items.length}</span>
              </div>
              <div className="despensa-apple-wallet-index-list">
                {items.map((item) => {
                  const key = getItemKey(item);
                  const isCurrent =
                    activeInspectorItem && getItemKey(activeInspectorItem) === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`despensa-apple-wallet-index-row${isCurrent ? " is-current" : ""}`}
                      onClick={() => bringToFrontAndFocus(key)}
                    >
                      <span
                        className="despensa-apple-wallet-index-bar"
                        style={{ background: getItemBadgeColor(item) }}
                        aria-hidden="true"
                      />
                      <span className="despensa-apple-wallet-index-text">
                        <span className="despensa-apple-wallet-index-name">
                          {getItemTitle(item)}
                        </span>
                        <span className="despensa-apple-wallet-index-sub">
                          {getItemSubtitle(item)}
                        </span>
                      </span>
                      <ChevronRight size={15} className="despensa-apple-wallet-index-chevron" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>

      {carnetModalSeguro && (
        <SeguroCarnetFotoModal
          seguro={carnetModalSeguro}
          onClose={() => setCarnetModalSeguro(null)}
        />
      )}
    </div>
  );
}
