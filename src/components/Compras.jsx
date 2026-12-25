import React, { useMemo, useState } from "react";
import { Package, ClipboardList, Sparkles, ArrowLeft, ShoppingCart, Check, Plus, Minus, ChevronDown, ChevronUp, Store, Pause, CalendarDays, Cpu } from "lucide-react";
import { calcularSugerenciasRecompra } from "../lib/recomendaciones";
import { updateOrdenCompra } from "../lib/db";
import ProductoImagen from "./ProductoImagen.jsx";
import Catalogo from "./Catalogo.jsx";
import AgendaSupermercado from "./AgendaSupermercado.jsx";

const ESTADO_COLORES = {
  Borrador: { bg: "var(--line-soft)", color: "var(--ink-soft)" },
  "Enviada a proveedor": { bg: "var(--stamp-bg)", color: "var(--stamp)" },
  "Compra presencial": { bg: "var(--amber-bg)", color: "var(--amber)" },
  Completada: { bg: "var(--sage-bg)", color: "var(--sage)" },
  Cancelada: { bg: "var(--line-soft)", color: "var(--ink-soft)" },
};

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

function totalOrden(orden) {
  return (orden.items || []).reduce((s, it) => s + (Number(it.precioUnitario) || 0) * (Number(it.cantidad) || 0), 0);
}

export default function Compras({
  products,
  ordenesCompra,
  historialCompras,
  onNavigate,
  onOpenOrdenChecklist,
  entidades,
  categoriasGasto,
  comprasProrateadas,
  focusProductId,
  onClearFocus,
  eventos = [],
  reportesSupermercado = [],
  diasCobro = [15, 30],
}) {
  const [vista, setVista] = useState("catalogo");
  const [historicasDesplegadas, setHistoricasDesplegadas] = useState(false);
  const [busyOrdenId, setBusyOrdenId] = useState(null);

  const ordenesVigentes = useMemo(
    () => (ordenesCompra || []).filter((o) => o.estado !== "Completada" && o.estado !== "Cancelada"),
    [ordenesCompra]
  );

  const ordenActiva = ordenesVigentes[0] || null;
  const totalItemsOrdenActiva = useMemo(
    () => ordenesVigentes.reduce((s, o) => s + (o.items || []).length, 0),
    [ordenesVigentes]
  );

  const sugerencias = useMemo(() => {
    const productIds = new Set((products || []).map((p) => p.id));
    return calcularSugerenciasRecompra(historialCompras || []).filter((s) => productIds.has(s.productId));
  }, [products, historialCompras]);

  const ordenesHistoricasRecientes = useMemo(
    () => (ordenesCompra || []).filter((o) => o.estado === "Completada" || o.estado === "Cancelada").slice(0, 5),
    [ordenesCompra]
  );

  const productMap = useMemo(() => {
    const map = new Map();
    (products || []).forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const toggleCompradoItem = async (orden, idx) => {
    const nuevosItems = (orden.items || []).map((it, i) => (i === idx ? { ...it, comprado: !it.comprado } : it));
    await updateOrdenCompra(orden.id, { items: nuevosItems });
  };

  const cambiarCantidadItem = async (orden, idx, nuevaCantidad) => {
    const cant = Math.max(1, parseInt(nuevaCantidad, 10) || 1);
    const nuevosItems = (orden.items || []).map((it, i) => (i === idx ? { ...it, cantidad: cant } : it));
    await updateOrdenCompra(orden.id, { items: nuevosItems });
  };

  const iniciarCompraPresencial = async (orden) => {
    setBusyOrdenId(orden.id);
    try {
      await updateOrdenCompra(orden.id, {
        estado: "Compra presencial",
        modalidad: "Presencial",
        items: (orden.items || []).map((it) => ({ ...it, comprado: Boolean(it.comprado) })),
      });
    } finally {
      setBusyOrdenId(null);
    }
  };

  const pausarCompraPresencial = async (orden) => {
    setBusyOrdenId(orden.id);
    try {
      await updateOrdenCompra(orden.id, { estado: "Borrador", modalidad: null });
    } finally {
      setBusyOrdenId(null);
    }
  };

  return (
    <div>
      {/* Selector compacto: Catálogo | Orden activa */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
          marginBottom: 12,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: 4,
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 10,
          }}
        >
          <button
            type="button"
            onClick={() => setVista("catalogo")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              fontSize: 12.5,
              fontWeight: vista === "catalogo" ? 600 : 500,
              background: vista === "catalogo" ? "var(--sage)" : "transparent",
              color: vista === "catalogo" ? "#fff" : "var(--ink)",
              border: "none",
              borderRadius: 7,
              cursor: "pointer",
            }}
          >
            <Package size={14} />
            <span>Catálogo</span>
            <span
              className="despensa-mono"
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                padding: "1px 6px",
                borderRadius: 12,
                background: vista === "catalogo" ? "rgba(255,255,255,0.22)" : "var(--line-soft)",
                color: vista === "catalogo" ? "#fff" : "var(--ink-soft)",
              }}
            >
              {(products || []).length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setVista("orden")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              fontSize: 12.5,
              fontWeight: vista === "orden" ? 600 : 500,
              background: vista === "orden" ? "var(--sage)" : "transparent",
              color: vista === "orden" ? "#fff" : "var(--ink)",
              border: "none",
              borderRadius: 7,
              cursor: "pointer",
            }}
          >
            <ShoppingCart size={14} />
            <span>{ordenActiva ? `Orden activa` : "Órdenes"}</span>
            <span
              className="despensa-mono"
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                padding: "1px 6px",
                borderRadius: 12,
                background: vista === "orden" ? "rgba(255,255,255,0.22)" : ordenesVigentes.length > 0 ? "var(--sage-bg)" : "var(--line-soft)",
                color: vista === "orden" ? "#fff" : ordenesVigentes.length > 0 ? "var(--sage)" : "var(--ink-soft)",
              }}
            >
              {totalItemsOrdenActiva}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setVista("agendar")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              fontSize: 12.5,
              fontWeight: vista === "agendar" ? 600 : 500,
              background: vista === "agendar" ? "var(--sage)" : "transparent",
              color: vista === "agendar" ? "#fff" : "var(--ink)",
              border: "none",
              borderRadius: 7,
              cursor: "pointer",
            }}
          >
            <CalendarDays size={14} />
            <span>Agendar</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate && onNavigate("agentes")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              fontSize: 12.5,
              fontWeight: 500,
              background: "transparent",
              color: "var(--sage)",
              border: "none",
              borderRadius: 7,
              cursor: "pointer",
            }}
          >
            <Cpu size={14} />
            <span>Agente</span>
          </button>
        </div>

        {vista === "orden" && (
          <button
            type="button"
            onClick={() => setVista("catalogo")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 12px",
              fontSize: 12,
              fontWeight: 600,
              background: "var(--paper)",
              color: "var(--ink)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            <ArrowLeft size={13} /> Volver al catálogo
          </button>
        )}
      </div>

      {vista === "catalogo" ? (
        <Catalogo
          products={products}
          entidades={entidades}
          historialCompras={historialCompras}
          ordenesCompra={ordenesCompra}
          onNavigate={onNavigate}
          onGoToOrdenActiva={() => setVista("orden")}
          categoriasGasto={categoriasGasto}
          comprasProrateadas={comprasProrateadas}
          focusProductId={focusProductId}
          onClearFocus={onClearFocus}
        />
      ) : vista === "agendar" ? (
        <AgendaSupermercado
          entidades={entidades}
          eventos={eventos}
          reportes={reportesSupermercado}
          diasCobro={diasCobro}
          ordenActiva={ordenActiva}
        />
      ) : (
        <>
      {/* Primero: Orden de compra habilitada y su listado */}
      <div style={{ marginBottom: 22 }}>
        <div
          className="despensa-tab-font"
          style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 8 }}
        >
          {ordenesVigentes.length > 1 ? "Órdenes de compra habilitadas" : "Orden de compra habilitada"}
        </div>

        {ordenesVigentes.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              padding: "2rem 1rem",
              color: "var(--ink-soft)",
              fontSize: 13,
              background: "var(--card)",
              border: "1px solid var(--line)",
              borderRadius: 12,
            }}
          >
            <ShoppingCart size={22} style={{ marginBottom: 8, opacity: 0.6 }} />
            <div>No tienes ninguna orden de compra habilitada en este momento.</div>
            <div style={{ display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
              <button
                type="button"
                onClick={() => onNavigate("ordenes-compra")}
                style={{
                  padding: "8px 16px",
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: "var(--sage)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  cursor: "pointer",
                }}
              >
                Crear orden de compra
              </button>
              <button
                type="button"
                onClick={() => setVista("catalogo")}
                style={{
                  padding: "8px 16px",
                  fontSize: 12.5,
                  fontWeight: 500,
                  background: "var(--paper)",
                  color: "var(--ink)",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  cursor: "pointer",
                }}
              >
                Ir al catálogo de productos
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            {ordenesVigentes.map((o) => {
              const estadoStyle = ESTADO_COLORES[o.estado] || ESTADO_COLORES.Borrador;
              const items = o.items || [];
              const esPresencial = o.estado === "Compra presencial";
              const compradosCount = items.filter((it) => it.comprado).length;
              const busy = busyOrdenId === o.id;
              return (
                <div
                  key={o.id}
                  style={{
                    background: "transparent",
                    border: "none",
                    padding: "4px 0",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "0 4px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 }}>
                      <span className="despensa-mono" style={{ fontSize: 15, fontWeight: 700 }}>{o.folio}</span>
                      <span
                        className="despensa-tab-font"
                        style={{ fontSize: 10.5, fontWeight: 600, padding: "2px 8px", borderRadius: 20, background: estadoStyle.bg, color: estadoStyle.color }}
                      >
                        {o.estado}
                      </span>
                      {o.proveedorNombre && (
                        <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>· {o.proveedorNombre}</span>
                      )}
                    </div>
                    {esPresencial && items.length > 0 && (
                      <span className="despensa-mono" style={{ fontSize: 11.5, fontWeight: 600, color: "var(--sage)" }}>
                        {compradosCount}/{items.length} marcados
                      </span>
                    )}
                  </div>

                  {/* Acciones directas de la orden */}
                  <div style={{ display: "flex", gap: 8, marginTop: 12, padding: "0 6px", flexWrap: "wrap", alignItems: "center" }}>
                    {!esPresencial ? (
                      <button
                        type="button"
                        disabled={busy || items.length === 0}
                        onClick={() => iniciarCompraPresencial(o)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "9px 16px",
                          fontSize: 13,
                          fontWeight: 600,
                          background: items.length === 0 ? "var(--line)" : "var(--sage)",
                          color: "#fff",
                          border: "none",
                          borderRadius: 9,
                          cursor: busy || items.length === 0 ? "not-allowed" : "pointer",
                        }}
                      >
                        <Store size={15} /> {busy ? "Iniciando…" : "Iniciar compra"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => pausarCompraPresencial(o)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "8px 13px",
                          fontSize: 12.5,
                          fontWeight: 600,
                          background: "var(--amber-bg)",
                          color: "var(--amber)",
                          border: "none",
                          borderRadius: 9,
                          cursor: busy ? "wait" : "pointer",
                        }}
                      >
                        <Pause size={13} /> {busy ? "Pausando…" : "Salir del checklist"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => (onOpenOrdenChecklist ? onOpenOrdenChecklist(o.id) : onNavigate("ordenes-compra"))}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "8px 13px",
                        fontSize: 12,
                        fontWeight: 500,
                        background: "var(--line-soft)",
                        color: "var(--ink)",
                        border: "none",
                        borderRadius: 9,
                        cursor: "pointer",
                      }}
                    >
                      <ClipboardList size={13} /> Gestionar orden
                    </button>
                  </div>

                  {/* Barra de progreso sutil cuando el checklist está activo */}
                  {esPresencial && items.length > 0 && (
                    <div style={{ margin: "12px 6px 2px", height: 5, borderRadius: 99, background: "var(--line-soft)", overflow: "hidden" }}>
                      <div
                        style={{
                          width: `${(compradosCount / items.length) * 100}%`,
                          height: "100%",
                          background: "var(--sage)",
                          borderRadius: 99,
                          transition: "width 0.2s ease",
                        }}
                      />
                    </div>
                  )}

                  {/* Listado amplio, sin contornos ni separaciones */}
                  <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 2 }}>
                    {items.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: "var(--ink-soft)", padding: "12px 6px" }}>
                        Esta orden todavía no tiene productos agregados.
                      </div>
                    ) : (
                      items.map((it, idx) => {
                        const producto = it.productId ? productMap.get(it.productId) : null;
                        const imgSrc = it.imagenUrl || producto?.imageUrl || "";
                        const esImgExterna = Boolean(it.imagenUrl);
                        const qty = Math.max(1, parseInt(it.cantidad, 10) || 1);
                        const precioUnit = Number(it.precioUnitario) || 0;
                        const checked = esPresencial && Boolean(it.comprado);
                        return (
                          <div
                            key={`${o.id}-${idx}-${it.productId || it.productName}`}
                            role={esPresencial ? "checkbox" : undefined}
                            aria-checked={esPresencial ? checked : undefined}
                            onClick={() => {
                              if (esPresencial) toggleCompradoItem(o, idx);
                            }}
                            className={`despensa-orden-item-row${checked ? " despensa-orden-item-row--checked" : ""}`}
                            style={{ cursor: esPresencial ? "pointer" : "default" }}
                          >
                            {esPresencial && (
                              <span
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: "50%",
                                  flexShrink: 0,
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  background: checked ? "var(--sage)" : "transparent",
                                  border: checked ? "none" : "2px solid var(--ink-soft)",
                                  color: "#fff",
                                }}
                              >
                                {checked && <Check size={16} strokeWidth={2.75} />}
                              </span>
                            )}
                            <div
                              style={{
                                width: 42,
                                height: 42,
                                borderRadius: 8,
                                flexShrink: 0,
                                background: imgSrc && esImgExterna ? "#ffffff" : "var(--line-soft)",
                                padding: imgSrc && esImgExterna ? 2 : 0,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                overflow: "hidden",
                              }}
                            >
                              {imgSrc ? (
                                <ProductoImagen
                                  src={imgSrc}
                                  alt={it.productName || ""}
                                  fit={esImgExterna ? "contain" : "cover"}
                                  fallback={<Package size={18} style={{ color: "var(--ink-soft)" }} />}
                                />
                              ) : (
                                <Package size={18} style={{ color: "var(--ink-soft)" }} />
                              )}
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: 15,
                                  fontWeight: 500,
                                  lineHeight: 1.25,
                                  textDecoration: checked ? "line-through" : "none",
                                  color: checked ? "var(--ink-soft)" : "var(--ink)",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                                title={it.productName}
                              >
                                {it.productName}
                              </div>
                              {precioUnit > 0 && (
                                <div className="despensa-mono" style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
                                  {formatMoney(precioUnit)} c/u
                                </div>
                              )}
                            </div>
                            <div
                              onClick={(e) => e.stopPropagation()}
                              style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}
                            >
                              <button
                                type="button"
                                className="despensa-orden-qty-btn"
                                disabled={qty <= 1}
                                onClick={() => cambiarCantidadItem(o, idx, qty - 1)}
                                aria-label={`Quitar cantidad de ${it.productName}`}
                                title="Quitar cantidad"
                              >
                                <Minus size={14} />
                              </button>
                              <span
                                className="despensa-mono"
                                style={{ minWidth: 24, textAlign: "center", fontSize: 14, fontWeight: 700, color: checked ? "var(--ink-soft)" : "var(--ink)" }}
                              >
                                {qty}
                              </span>
                              <button
                                type="button"
                                className="despensa-orden-qty-btn"
                                onClick={() => cambiarCantidadItem(o, idx, qty + 1)}
                                aria-label={`Agregar cantidad de ${it.productName}`}
                                title="Agregar cantidad"
                              >
                                <Plus size={14} />
                              </button>
                            </div>
                            {it.precioUnitario != null && (
                              <span
                                className="despensa-mono despensa-orden-subtotal"
                                style={{ fontSize: 13.5, fontWeight: 700, minWidth: 78, textAlign: "right", flexShrink: 0, color: checked ? "var(--ink-soft)" : "var(--ink)" }}
                              >
                                {formatMoney(precioUnit * qty)}
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Resumen y total después del listado de la orden */}
                  <div
                    style={{
                      marginTop: 12,
                      padding: "12px 14px",
                      borderRadius: 10,
                      background: "var(--card)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                      <span>{items.length} producto(s)</span>
                      <span> · {items.reduce((s, it) => s + (Math.max(1, parseInt(it.cantidad, 10) || 1)), 0)} unidad(es)</span>
                      {o.fecha ? <span> · {formatDateDisplay(o.fecha)}</span> : null}
                      {o.categoriaGasto && o.fechaPlaneada ? (
                        <span> · {o.categoriaGasto} ({formatDateDisplay(o.fechaPlaneada)})</span>
                      ) : null}
                    </div>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                      <span style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>Total estimado</span>
                      <span className="despensa-mono" style={{ fontSize: 18, fontWeight: 700, color: "var(--ink)" }}>
                        {formatMoney(totalOrden(o))}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {sugerencias.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
            <Sparkles size={13} style={{ color: "var(--sage)" }} />
            <span className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
              Deberías reabastecer
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {sugerencias.slice(0, 5).map((s) => (
              <div
                key={s.productId}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  background: s.vencido ? "var(--stamp-bg)" : "var(--sage-bg)",
                  border: `1px solid ${s.vencido ? "var(--stamp)" : "var(--sage)"}`,
                  borderRadius: 10,
                  padding: "8px 12px",
                  fontSize: 12.5,
                }}
              >
                <span>{s.productName}</span>
                <span style={{ color: s.vencido ? "var(--stamp)" : "var(--sage)", fontSize: 11 }}>
                  cada ~{s.promedioDias}d · última hace {s.diasDesdeUltima}d
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {ordenesHistoricasRecientes.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setHistoricasDesplegadas((v) => !v)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              padding: "10px 6px",
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "var(--ink-soft)",
            }}
          >
            <span className="despensa-tab-font" style={{ fontSize: 11.5, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.03em" }}>
              Órdenes históricas ({ordenesHistoricasRecientes.length})
            </span>
            {historicasDesplegadas ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {historicasDesplegadas && (
            <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 4 }}>
              {ordenesHistoricasRecientes.map((o) => {
                const estadoStyle = ESTADO_COLORES[o.estado] || ESTADO_COLORES.Borrador;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onNavigate("ordenes-compra")}
                    className="despensa-orden-item-row"
                    style={{ textAlign: "left", cursor: "pointer", minHeight: 50 }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>{o.folio}</span>
                        <span
                          className="despensa-tab-font"
                          style={{ fontSize: 10, fontWeight: 600, padding: "1px 7px", borderRadius: 20, background: estadoStyle.bg, color: estadoStyle.color }}
                        >
                          {o.estado}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
                        {formatDateDisplay(o.fecha)} · {(o.items || []).length} producto(s)
                      </div>
                    </div>
                    <span className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)", flexShrink: 0 }}>{formatMoney(totalOrden(o))}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
}
