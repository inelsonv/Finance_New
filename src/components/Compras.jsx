import React, { useMemo, useState } from "react";
import { Package, ClipboardList, Sparkles, ArrowRight, ArrowLeft, ShoppingCart, UtensilsCrossed, Check } from "lucide-react";
import { calcularSugerenciasRecompra } from "../lib/recomendaciones";
import { updateOrdenCompra } from "../lib/db";
import ProductoImagen from "./ProductoImagen.jsx";
import { AppTooltip } from "./AppTooltip.jsx";
import Catalogo from "./Catalogo.jsx";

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
}) {
  const [vista, setVista] = useState("catalogo");

  const ordenesVigentes = useMemo(
    () => (ordenesCompra || []).filter((o) => o.estado !== "Completada" && o.estado !== "Cancelada"),
    [ordenesCompra]
  );

  const ordenActiva = ordenesVigentes[0] || null;
  const totalItemsOrdenActiva = useMemo(
    () => ordenesVigentes.reduce((s, o) => s + (o.items || []).length, 0),
    [ordenesVigentes]
  );

  const totalVigente = useMemo(() => ordenesVigentes.reduce((s, o) => s + totalOrden(o), 0), [ordenesVigentes]);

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

  return (
    <div>
      {/* Selector de flujo: 1. Catálogo -> 2. Orden de compra activa */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
          marginBottom: 16,
          padding: "8px 10px",
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setVista("catalogo")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "8px 14px",
              fontSize: 13,
              fontWeight: vista === "catalogo" ? 600 : 500,
              background: vista === "catalogo" ? "var(--sage)" : "transparent",
              color: vista === "catalogo" ? "#fff" : "var(--ink)",
              border: vista === "catalogo" ? "none" : "1px solid var(--line)",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            <Package size={15} />
            <span>Catálogo</span>
            <span
              className="despensa-mono"
              style={{
                fontSize: 11,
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
              gap: 7,
              padding: "8px 14px",
              fontSize: 13,
              fontWeight: vista === "orden" ? 600 : 500,
              background: vista === "orden" ? "var(--sage)" : "transparent",
              color: vista === "orden" ? "#fff" : "var(--ink)",
              border: vista === "orden" ? "none" : "1px solid var(--line)",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            <ShoppingCart size={15} />
            <span>Orden activa</span>
            <span
              className="despensa-mono"
              style={{
                fontSize: 11,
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
        </div>

        {vista === "catalogo" ? (
          <button
            type="button"
            onClick={() => setVista("orden")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              fontSize: 12.5,
              fontWeight: 600,
              background: ordenActiva ? "var(--ink)" : "var(--paper)",
              color: ordenActiva ? "var(--paper)" : "var(--ink)",
              border: ordenActiva ? "none" : "1px solid var(--line)",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            {ordenActiva ? (
              <>
                Ir a orden activa ({ordenActiva.folio}) <ArrowRight size={13} />
              </>
            ) : (
              <>
                Ver órdenes de compra <ArrowRight size={13} />
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setVista("catalogo")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              fontSize: 12.5,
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
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 16 }}>
        <SummaryCard
          label="Productos en catálogo"
          value={(products || []).length}
          tooltip="Artículos e insumos registrados en tu catálogo personal con su precio de referencia."
        />
        <SummaryCard
          label="Órdenes habilitadas"
          value={ordenesVigentes.length}
          color="var(--amber)"
          tooltip="Órdenes de compra activas (borrador, enviadas o presenciales) que aún no han sido completadas ni canceladas."
        />
        <SummaryCard
          label="Monto en órdenes vigentes"
          value={formatMoney(totalVigente)}
          mono
          color="var(--stamp)"
          tooltip="Importe total proyectado sumando todos los artículos de tus órdenes de compra activas."
        />
        <SummaryCard
          label="Sugerencias de recompra"
          value={sugerencias.length}
          color="var(--sage)"
          tooltip="Productos que sueles comprar con frecuencia y están próximos a requerir reposición según tu historial."
        />
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={() => setVista("catalogo")}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            fontSize: 12.5,
            fontWeight: 600,
            background: "var(--sage)",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          <Package size={14} /> Agregar desde el catálogo <ArrowRight size={12} />
        </button>
        <button
          type="button"
          onClick={() => onNavigate("ordenes-compra")}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            fontSize: 12.5,
            fontWeight: 500,
            background: "var(--card)",
            color: "var(--ink)",
            border: "1px solid var(--line)",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          <ClipboardList size={14} /> Ir a Órdenes de compra <ArrowRight size={12} />
        </button>
        <button
          type="button"
          onClick={() => onNavigate("recetas")}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            fontSize: 12.5,
            fontWeight: 500,
            background: "var(--card)",
            color: "var(--sage)",
            border: "1px solid var(--sage)",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          <UtensilsCrossed size={14} /> Sugerir platos con IA <ArrowRight size={12} />
        </button>
      </div>

      {/* Primero: Orden de compra habilitada */}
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
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {ordenesVigentes.map((o) => {
              const estadoStyle = ESTADO_COLORES[o.estado] || ESTADO_COLORES.Borrador;
              const items = o.items || [];
              const esPresencial = o.estado === "Compra presencial";
              return (
                <div
                  key={o.id}
                  style={{
                    background: "var(--card)",
                    border: "1px solid var(--sage)",
                    borderRadius: 12,
                    padding: "14px 16px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span className="despensa-mono" style={{ fontSize: 14.5, fontWeight: 700 }}>{o.folio}</span>
                        <span
                          className="despensa-tab-font"
                          style={{ fontSize: 10.5, fontWeight: 600, padding: "2px 8px", borderRadius: 20, background: estadoStyle.bg, color: estadoStyle.color }}
                        >
                          {o.estado}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 3 }}>
                        {formatDateDisplay(o.fecha)} · {items.length} producto(s)
                        {o.proveedorNombre ? ` · ${o.proveedorNombre}` : ""}
                      </div>
                      {o.categoriaGasto && o.fechaPlaneada && (
                        <div style={{ marginTop: 5 }}>
                          <span
                            className="despensa-mono"
                            style={{ fontSize: 10.5, fontWeight: 600, padding: "1px 7px", borderRadius: 12, background: "var(--sage-bg)", color: "var(--sage)" }}
                          >
                            {o.categoriaGasto} · planeada para {formatDateDisplay(o.fechaPlaneada)}
                          </span>
                        </div>
                      )}
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Total estimado</div>
                      <div className="despensa-mono" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)" }}>
                        {formatMoney(totalOrden(o))}
                      </div>
                    </div>
                  </div>

                  <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                    {items.length === 0 ? (
                      <div style={{ fontSize: 12, color: "var(--ink-soft)", padding: "8px 0" }}>
                        Esta orden todavía no tiene productos agregados.
                      </div>
                    ) : (
                      items.map((it, idx) => {
                        const producto = it.productId ? productMap.get(it.productId) : null;
                        const imgSrc = it.imagenUrl || producto?.imageUrl || "";
                        const esImgExterna = Boolean(it.imagenUrl);
                        return (
                          <div
                            key={idx}
                            onClick={() => {
                              if (esPresencial) toggleCompradoItem(o, idx);
                            }}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              background: esPresencial && it.comprado ? "var(--sage-bg)" : "var(--paper)",
                              border: esPresencial && it.comprado ? "1px solid var(--sage)" : "1px solid var(--line-soft)",
                              borderRadius: 8,
                              padding: "7px 10px",
                              cursor: esPresencial ? "pointer" : "default",
                            }}
                          >
                            <div
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 6,
                                flexShrink: 0,
                                background: imgSrc && esImgExterna ? "#ffffff" : "var(--line-soft)",
                                border: imgSrc && esImgExterna ? "1px solid var(--line)" : "none",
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
                                  fallback={<Package size={15} style={{ color: "var(--ink-soft)" }} />}
                                />
                              ) : (
                                <Package size={15} style={{ color: "var(--ink-soft)" }} />
                              )}
                            </div>
                            <span
                              style={{
                                flex: 1,
                                minWidth: 0,
                                fontSize: 12.5,
                                fontWeight: 500,
                                textDecoration: esPresencial && it.comprado ? "line-through" : "none",
                                color: esPresencial && it.comprado ? "var(--ink-soft)" : "var(--ink)",
                              }}
                            >
                              {it.productName}
                            </span>
                            <span className="despensa-mono" style={{ fontSize: 11.5, color: "var(--ink-soft)", flexShrink: 0 }}>
                              x{it.cantidad}
                            </span>
                            {it.precioUnitario != null && (
                              <span className="despensa-mono" style={{ fontSize: 12, fontWeight: 600, flexShrink: 0 }}>
                                {formatMoney(Number(it.precioUnitario) * Number(it.cantidad))}
                              </span>
                            )}
                            {esPresencial && (
                              <span
                                style={{
                                  width: 22,
                                  height: 22,
                                  borderRadius: "50%",
                                  flexShrink: 0,
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  background: it.comprado ? "var(--sage)" : "transparent",
                                  border: it.comprado ? "none" : "1.5px solid var(--line)",
                                  color: "#fff",
                                }}
                              >
                                {it.comprado && <Check size={13} />}
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={() => (onOpenOrdenChecklist ? onOpenOrdenChecklist(o.id) : onNavigate("ordenes-compra"))}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "7px 13px",
                        fontSize: 12,
                        fontWeight: 600,
                        background: "var(--sage)",
                        color: "#fff",
                        border: "none",
                        borderRadius: 8,
                        cursor: "pointer",
                      }}
                    >
                      <ClipboardList size={13} /> Gestionar orden <ArrowRight size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setVista("catalogo")}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "7px 13px",
                        fontSize: 12,
                        fontWeight: 500,
                        background: "var(--paper)",
                        color: "var(--ink)",
                        border: "1px solid var(--line)",
                        borderRadius: 8,
                        cursor: "pointer",
                      }}
                    >
                      <Package size={13} /> Volver al catálogo
                    </button>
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
          <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 8 }}>
            Órdenes de compra recientes
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {ordenesHistoricasRecientes.map((o) => {
              const estadoStyle = ESTADO_COLORES[o.estado] || ESTADO_COLORES.Borrador;
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onNavigate("ordenes-compra")}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    borderRadius: 10,
                    padding: "10px 12px",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className="despensa-mono" style={{ fontSize: 13, fontWeight: 700 }}>{o.folio}</span>
                      <span
                        className="despensa-tab-font"
                        style={{ fontSize: 10, fontWeight: 600, padding: "1px 7px", borderRadius: 20, background: estadoStyle.bg, color: estadoStyle.color }}
                      >
                        {o.estado}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
                      {formatDateDisplay(o.fecha)} · {(o.items || []).length} producto(s)
                    </div>
                  </div>
                  <span className="despensa-mono" style={{ fontSize: 13, fontWeight: 600, flexShrink: 0 }}>{formatMoney(totalOrden(o))}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}

function SummaryCard({ label, value, mono, color, tooltip }) {
  const card = (
    <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", cursor: tooltip ? "help" : "default" }}>
      <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 2 }}>
        <span className={tooltip ? "despensa-concept-hint" : undefined}>{label}</span>
      </div>
      <div className={mono ? "despensa-mono" : "despensa-tab-font"} style={{ fontSize: 16, fontWeight: 600, color: color || "var(--ink)" }}>
        {value}
      </div>
    </div>
  );
  if (!tooltip) return card;
  return (
    <AppTooltip as="div" fullWidth title={label} content={tooltip} placement="top">
      {card}
    </AppTooltip>
  );
}
