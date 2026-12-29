import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Package, ClipboardList, Sparkles, ArrowLeft, ShoppingCart, Check, Plus, Minus, ChevronDown, ChevronUp, Store, Pause, CalendarDays, Cpu, MapPin, UtensilsCrossed, Pill, Wrench, Truck, Coffee, ShoppingBag, X, CreditCard, Trash2 } from "lucide-react";
import { calcularSugerenciasRecompra } from "../lib/recomendaciones";
import {
  updateOrdenCompra,
  watchMapaSupermercado,
  guardarMapaSupermercado,
  registrarUbicacionProductoMapa,
} from "../lib/db";
import {
  normalizarClaveTienda,
  normalizarClaveProducto,
  normalizarMapa,
  calcularRutaCompra,
} from "../lib/mapaSupermercado";
import { confirm } from "../lib/confirm";
import { resolverEntidadOrden, tieneTarjetaAfiliado } from "../lib/tarjetaAfiliado";
import ProductoImagen from "./ProductoImagen.jsx";
import EntidadLogoBadge, { resolverEntidadProducto } from "./EntidadLogoBadge.jsx";
import Catalogo from "./Catalogo.jsx";
import AgendaSupermercado from "./AgendaSupermercado.jsx";
import MapaSupermercado from "./MapaSupermercado.jsx";
import SwipeableRow from "./SwipeableRow.jsx";
import TarjetaAfiliadoModal from "./TarjetaAfiliadoModal.jsx";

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

function ChecklistPresencialConMapa({
  orden,
  productMap,
  entidades = [],
  onToggleItem,
  onCambiarCantidad,
  onEliminarItem,
}) {
  const items = orden.items || [];
  const tiendaKey = normalizarClaveTienda(orden.proveedorId, orden.proveedorNombre);
  const tiendaNombre = orden.proveedorNombre || "Supermercado";

  const [mapaRaw, setMapaRaw] = useState(null);
  const [ordenarPorRuta, setOrdenarPorRuta] = useState(true);
  const [zonaFiltradaId, setZonaFiltradaId] = useState(null);
  const [productoParaUbicar, setProductoParaUbicar] = useState(null);
  const [avisoMapa, setAvisoMapa] = useState("");
  const caminataRef = useRef({ grabando: false, mx: 0, my: 0, pasos: 0, headingDeg: 0 });
  const handleEstadoCaminataChange = useCallback((st) => {
    caminataRef.current = st;
  }, []);

  useEffect(() => {
    setZonaFiltradaId(null);
    setProductoParaUbicar(null);
    const unsub = watchMapaSupermercado(
      tiendaKey,
      (docData) => setMapaRaw(docData),
      () => {}
    );
    return () => unsub && unsub();
  }, [tiendaKey]);

  const mapaActivo = useMemo(
    () => normalizarMapa(mapaRaw, tiendaKey, tiendaNombre),
    [mapaRaw, tiendaKey, tiendaNombre]
  );

  const rutaCompra = useMemo(
    () => calcularRutaCompra(items, mapaActivo),
    [items, mapaActivo]
  );

  const guardarUbicacion = async ({ productKey, productId, productName, zonaId, estante, x, y, ordenRecorrido }) => {
    if (!productKey) return;
    const zonaObj = mapaActivo.zonas.find((z) => z.id === zonaId);
    try {
      await registrarUbicacionProductoMapa(tiendaKey, {
        tiendaNombre,
        zonasDefault: mapaActivo.zonas,
        productKey,
        productId,
        productName,
        zonaId,
        estante,
        x,
        y,
        ordenRecorrido,
      });
      setProductoParaUbicar(null);
      if (zonaObj) {
        setAvisoMapa(`"${productName}" ubicado en ${zonaObj.nombre}`);
        setTimeout(() => setAvisoMapa(""), 2600);
      }
    } catch (err) {
      console.error("Error guardando ubicación en mapa:", err);
    }
  };

  const guardarPlano = async (nuevasZonas) => {
    await guardarMapaSupermercado(tiendaKey, {
      tiendaNombre,
      zonas: nuevasZonas,
    });
    setAvisoMapa("Plano del supermercado guardado");
    setTimeout(() => setAvisoMapa(""), 2600);
  };

  const guardarTrazoCaminado = async ({ trazoCaminado, etiquetasCaminadas }) => {
    await guardarMapaSupermercado(tiendaKey, {
      tiendaNombre,
      trazoCaminado,
      etiquetasCaminadas,
    });
    setAvisoMapa("Recorrido guardado en el mapa");
    setTimeout(() => setAvisoMapa(""), 2600);
  };

  const handleToggleConAprendizaje = async (entry) => {
    const it = entry.item;
    const seraComprado = !it.comprado;
    const compradosAntes = items.filter((x) => x.comprado).length;
    await onToggleItem(orden, entry.originalIdx);

    if (seraComprado) {
      const secuenciaPick = compradosAntes + 1;
      const productKey = entry.productKey || normalizarClaveProducto(it.productId, it.productName);
      const producto = it.productId ? productMap.get(it.productId) : null;
      const cam = caminataRef.current;
      const tienePinCaminado = Boolean(
        entry.ubicacion &&
          Number.isFinite(Number(entry.ubicacion.mx)) &&
          Number.isFinite(Number(entry.ubicacion.my))
      );

      if (cam?.grabando) {
        registrarUbicacionProductoMapa(tiendaKey, {
          tiendaNombre,
          zonasDefault: mapaActivo.zonas,
          productKey,
          productId: it.productId || null,
          productName: it.productName || "",
          ordenRecorrido: secuenciaPick,
          mx: cam.mx,
          my: cam.my,
        }).catch(() => {});
        setAvisoMapa(`Pin fijado en tu recorrido: "${it.productName}"`);
        setTimeout(() => setAvisoMapa(""), 2400);
        if (productoParaUbicar?.productKey === productKey) {
          setProductoParaUbicar(null);
        }
      } else {
        registrarUbicacionProductoMapa(tiendaKey, {
          tiendaNombre,
          zonasDefault: mapaActivo.zonas,
          productKey,
          productId: it.productId || null,
          productName: it.productName || "",
          ordenRecorrido: secuenciaPick,
        }).catch(() => {});

        if (!entry.estaMapeado && !tienePinCaminado) {
          setProductoParaUbicar({
            productKey,
            productId: it.productId || null,
            productName: it.productName || "",
            categoria: producto?.category || orden.categoriaGasto || "",
            zonaId: null,
            estante: "",
            ordenRecorrido: secuenciaPick,
          });
        } else if (productoParaUbicar?.productKey === productKey) {
          setProductoParaUbicar(null);
        }
      }
    }
  };

  const listaBase = ordenarPorRuta ? rutaCompra.ordenados : rutaCompra.enriquecidos;
  const listaVisible = zonaFiltradaId
    ? listaBase.filter((e) => e.zona?.id === zonaFiltradaId)
    : listaBase;

  return (
    <div style={{ marginTop: 12 }}>
      <MapaSupermercado
        tiendaNombre={tiendaNombre}
        mapa={mapaActivo}
        ruta={rutaCompra}
        zonaFiltradaId={zonaFiltradaId}
        onSelectZonaFiltro={setZonaFiltradaId}
        productoParaUbicar={productoParaUbicar}
        onCancelarUbicar={() => setProductoParaUbicar(null)}
        onGuardarUbicacionProducto={guardarUbicacion}
        onGuardarPlano={guardarPlano}
        onGuardarTrazoCaminado={guardarTrazoCaminado}
        onEstadoCaminataChange={handleEstadoCaminataChange}
        ordenarPorRuta={ordenarPorRuta}
        onToggleOrdenarPorRuta={setOrdenarPorRuta}
      />

      {avisoMapa && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 12px",
            marginBottom: 10,
            borderRadius: 10,
            background: "var(--sage-bg)",
            border: "1px solid var(--sage)",
            color: "var(--sage)",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          <Check size={14} />
          <span>{avisoMapa}</span>
        </div>
      )}

      {zonaFiltradaId && (() => {
        const zFil = mapaActivo.zonas.find((z) => z.id === zonaFiltradaId);
        return zFil ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              marginBottom: 8,
              padding: "6px 10px",
              borderRadius: 8,
              background: "var(--paper)",
              border: "1px solid var(--line)",
              fontSize: 12,
            }}
          >
            <span style={{ fontWeight: 600, color: "var(--ink)" }}>
              Pasillo: {zFil.nombre}
            </span>
            <button
              type="button"
              onClick={() => setZonaFiltradaId(null)}
              style={{
                border: "none",
                background: "transparent",
                color: "var(--blue)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                padding: 0,
              }}
            >
              Ver toda la lista
            </button>
          </div>
        ) : null;
      })()}

      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {items.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--ink-soft)", padding: "12px 6px" }}>
            Esta orden todavía no tiene productos agregados.
          </div>
        ) : listaVisible.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--ink-soft)", padding: "14px 6px", textAlign: "center" }}>
            Sin productos ubicados en este pasillo todavía. Toca el ícono de ubicación en cualquier producto para asignarlo aquí.
          </div>
        ) : (
          listaVisible.map((entry, visIdx) => {
            const it = entry.item;
            const idx = entry.originalIdx;
            const producto = it.productId ? productMap.get(it.productId) : null;
            const entidadProducto =
              resolverEntidadProducto(producto, entidades) ||
              resolverEntidadProducto({ tienda: it.tienda, urlReferencia: it.enlace }, entidades);
            const imgSrc = it.imagenUrl || producto?.imageUrl || "";
            const esImgExterna = Boolean(it.imagenUrl);
            const qty = Math.max(1, parseInt(it.cantidad, 10) || 1);
            const precioUnit = Number(it.precioUnitario) || 0;
            const checked = Boolean(it.comprado);
            const estaSeleccionadoUbicar = productoParaUbicar?.productKey === entry.productKey;
            const tienePinCaminado = Boolean(
              entry.ubicacion &&
                Number.isFinite(Number(entry.ubicacion.mx)) &&
                Number.isFinite(Number(entry.ubicacion.my))
            );
            const ubicadoEnMapa = entry.estaMapeado || tienePinCaminado;

            return (
              <SwipeableRow
                key={`${orden.id}-${idx}-${it.productId || it.productName}`}
                direction="right"
                borderRadius={10}
                background="transparent"
                deleteLabel="Borrar"
                disabled={!onEliminarItem}
                onDelete={() => onEliminarItem?.(orden, idx, it)}
              >
                <div
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => handleToggleConAprendizaje(entry)}
                  className={`despensa-orden-item-row${checked ? " despensa-orden-item-row--checked" : ""}`}
                  style={{
                    cursor: "pointer",
                    outline: estaSeleccionadoUbicar ? "1.5px solid var(--blue)" : "none",
                    borderRadius: 10,
                    background:
                      !checked && visIdx % 2 === 1
                        ? "color-mix(in srgb, var(--line-soft) 85%, var(--paper))"
                        : undefined,
                  }}
                >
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
                <div style={{ position: "relative", flexShrink: 0 }}>
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 8,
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
                  {entidadProducto && (
                    <EntidadLogoBadge
                      entidad={entidadProducto}
                      size={18}
                      borderColor="var(--card)"
                      style={{ position: "absolute", right: -4, bottom: -4, zIndex: 2 }}
                    />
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
                  <div style={{ fontSize: 11, marginTop: 2, color: ubicadoEnMapa && !checked ? "var(--blue)" : "var(--ink-soft)", fontWeight: ubicadoEnMapa ? 500 : 400, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {entry.estaMapeado ? (
                      <>
                        {entry.numeroParada ? `Parada #${entry.numeroParada} · ` : ""}
                        {entry.zona.nombre}
                        {entry.ubicacion?.estante ? ` · ${entry.ubicacion.estante}` : ""}
                      </>
                    ) : tienePinCaminado ? (
                      <>
                        {entry.numeroParada ? `Parada #${entry.numeroParada} · ` : ""}
                        Pin guardado en tu recorrido
                      </>
                    ) : (
                      precioUnit > 0 ? `${formatMoney(precioUnit)} c/u · Sin ubicar` : "Sin ubicar en el mapa"
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setProductoParaUbicar(
                      estaSeleccionadoUbicar
                        ? null
                        : {
                            productKey: entry.productKey,
                            productId: it.productId || null,
                            productName: it.productName || "",
                            categoria: producto?.category || orden.categoriaGasto || "",
                            zonaId: entry.zona?.id || null,
                            estante: entry.ubicacion?.estante || "",
                          }
                    );
                  }}
                  title={ubicadoEnMapa ? "Cambiar ubicación en el mapa" : "Ubicar producto en el mapa"}
                  aria-label={`Ubicar ${it.productName} en el mapa`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    flexShrink: 0,
                    border: estaSeleccionadoUbicar
                      ? "1px solid var(--blue)"
                      : "1px solid var(--line)",
                    background: estaSeleccionadoUbicar
                      ? "var(--blue)"
                      : ubicadoEnMapa
                      ? "var(--blue-bg)"
                      : "var(--card)",
                    color: estaSeleccionadoUbicar
                      ? "#fff"
                      : ubicadoEnMapa
                      ? "var(--blue)"
                      : "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  <MapPin size={14} />
                </button>
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}
                >
                  <button
                    type="button"
                    className="despensa-orden-qty-btn"
                    disabled={qty <= 1}
                    onClick={() => onCambiarCantidad(orden, idx, qty - 1)}
                    aria-label={`Quitar cantidad de ${it.productName}`}
                    title="Quitar cantidad"
                  >
                    <Minus size={14} />
                  </button>
                  <span
                    className="despensa-mono"
                    style={{ minWidth: 22, textAlign: "center", fontSize: 13.5, fontWeight: 700, color: checked ? "var(--ink-soft)" : "var(--ink)" }}
                  >
                    {qty}
                  </span>
                  <button
                    type="button"
                    className="despensa-orden-qty-btn"
                    onClick={() => onCambiarCantidad(orden, idx, qty + 1)}
                    aria-label={`Agregar cantidad de ${it.productName}`}
                    title="Agregar cantidad"
                  >
                    <Plus size={14} />
                  </button>
                </div>
                {it.precioUnitario != null && (
                  <span
                    className="despensa-mono despensa-orden-subtotal"
                    style={{ fontSize: 13, fontWeight: 700, minWidth: 72, textAlign: "right", flexShrink: 0, color: checked ? "var(--ink-soft)" : "var(--ink)" }}
                  >
                    {formatMoney(precioUnit * qty)}
                  </span>
                )}
                {onEliminarItem && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEliminarItem(orden, idx, it);
                    }}
                    title={`Borrar ${it.productName} de la orden`}
                    aria-label={`Borrar ${it.productName} de la orden`}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: 30,
                      height: 30,
                      borderRadius: 8,
                      flexShrink: 0,
                      border: "1px solid var(--line)",
                      background: "var(--card)",
                      color: "var(--stamp)",
                      cursor: "pointer",
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
                </div>
              </SwipeableRow>
            );
          })
        )}
      </div>
    </div>
  );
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
  tiposEntidad = [],
}) {
  const [vista, setVista] = useState("catalogo");
  const [historicasDesplegadas, setHistoricasDesplegadas] = useState(false);
  const [busyOrdenId, setBusyOrdenId] = useState(null);
  const [tipoEntidadFiltro, setTipoEntidadFiltro] = useState(null);
  const [entidadFiltroId, setEntidadFiltroId] = useState(null);
  const [tarjetaModal, setTarjetaModal] = useState(null); // { entidadId, initialMode } | null

  const entidadTarjetaActiva = useMemo(() => {
    if (!tarjetaModal?.entidadId) return null;
    return (entidades || []).find((e) => e.docId === tarjetaModal.entidadId) || null;
  }, [entidades, tarjetaModal]);

  const TIPOS_NO_COMERCIALES = useMemo(
    () => new Set(["banco", "aseguradora", "puesto de bolsa", "institución de gobierno", "institucion de gobierno"]),
    []
  );

  const pluralizarTipoNegocio = (tipo) => {
    const t = String(tipo || "").trim();
    const low = t.toLowerCase();
    if (low === "supermercado") return "Supermercados";
    if (low === "restaurante") return "Restaurantes";
    if (low === "farmacia") return "Farmacias";
    if (low === "ferretería" || low === "ferreteria") return "Ferreterías";
    if (low === "food truck") return "Food Trucks";
    if (low === "tienda") return "Tiendas";
    if (low === "cafetería" || low === "cafeteria") return "Cafeterías";
    if (low === "panadería" || low === "panaderia") return "Panaderías";
    return t;
  };

  const iconoPorTipoNegocio = (tipo) => {
    const low = String(tipo || "").toLowerCase();
    if (/restaurante|comida|comedor|pizz|hamburg|sushi|cocina/.test(low)) return UtensilsCrossed;
    if (/food\s*truck|camion|street/.test(low)) return Truck;
    if (/cafe|cafeter|panader|repost|helad|postre/.test(low)) return Coffee;
    if (/farmacia|salud|medic|cl[ií]nica/.test(low)) return Pill;
    if (/ferreter|construc|hogar|taller/.test(low)) return Wrench;
    if (/tienda|ropa|boutique|comercio|mall|plaza/.test(low)) return ShoppingBag;
    return Store;
  };

  const { tiposSugeridos, entidadesSugeridas } = useMemo(() => {
    const listaEntidades = Array.isArray(entidades) ? entidades : [];
    const listaProductos = Array.isArray(products) ? products : [];

    // Contar productos por entidad y por tipo
    const conteoPorEntidad = new Map();
    const conteoPorTipo = new Map();
    const imagenPorTipo = new Map();

    listaProductos.forEach((p) => {
      const ent = resolverEntidadProducto(p, listaEntidades);
      if (!ent) return;
      const entKey = ent.docId || ent.id || String(ent.name || "").toLowerCase();
      conteoPorEntidad.set(entKey, (conteoPorEntidad.get(entKey) || 0) + 1);
      const tipo = String(ent.type || "").trim();
      if (tipo) {
        const tipoLow = tipo.toLowerCase();
        conteoPorTipo.set(tipoLow, (conteoPorTipo.get(tipoLow) || 0) + 1);
        if (!imagenPorTipo.has(tipoLow) && (p.imageUrl || p.imagenUrl)) {
          imagenPorTipo.set(tipoLow, p.imageUrl || p.imagenUrl);
        }
      }
    });

    // Agrupar tipos comerciales disponibles desde el maestro de Entidades
    const mapaTipos = new Map();
    listaEntidades.forEach((e) => {
      const tipoRaw = String(e.type || "").trim();
      if (!tipoRaw) return;
      const tipoLow = tipoRaw.toLowerCase();
      const tieneProductos = (conteoPorTipo.get(tipoLow) || 0) > 0;
      if (TIPOS_NO_COMERCIALES.has(tipoLow) && !tieneProductos) return;
      if (!mapaTipos.has(tipoLow)) {
        mapaTipos.set(tipoLow, {
          tipo: tipoRaw,
          tipoLow,
          label: pluralizarTipoNegocio(tipoRaw),
          entidades: [],
          productosCount: conteoPorTipo.get(tipoLow) || 0,
          imagenMuestra: imagenPorTipo.get(tipoLow) || null,
        });
      }
      mapaTipos.get(tipoLow).entidades.push(e);
    });

    // Incluir también tipos personalizados creados en Entidades si son comerciales
    (tiposEntidad || []).forEach((tp) => {
      const nombre = String(tp?.nombre || "").trim();
      if (!nombre) return;
      const low = nombre.toLowerCase();
      if (TIPOS_NO_COMERCIALES.has(low) || mapaTipos.has(low)) return;
      mapaTipos.set(low, {
        tipo: nombre,
        tipoLow: low,
        label: pluralizarTipoNegocio(nombre),
        entidades: [],
        productosCount: conteoPorTipo.get(low) || 0,
        imagenMuestra: imagenPorTipo.get(low) || null,
      });
    });

    const tiposOrdenados = Array.from(mapaTipos.values()).sort((a, b) => {
      if (b.productosCount !== a.productosCount) return b.productosCount - a.productosCount;
      if (b.entidades.length !== a.entidades.length) return b.entidades.length - a.entidades.length;
      return a.label.localeCompare(b.label, "es");
    });

    // Entidades recomendadas (filtradas por tipo activo si hay uno seleccionado)
    const comerciales = listaEntidades.filter((e) => {
      const tipoLow = String(e.type || "").trim().toLowerCase();
      const entKey = e.docId || e.id || String(e.name || "").toLowerCase();
      if (tipoEntidadFiltro) {
        return tipoLow === tipoEntidadFiltro.toLowerCase();
      }
      if (TIPOS_NO_COMERCIALES.has(tipoLow) && !(conteoPorEntidad.get(entKey) > 0)) return false;
      return true;
    });

    comerciales.sort((a, b) => {
      const ka = a.docId || a.id || String(a.name || "").toLowerCase();
      const kb = b.docId || b.id || String(b.name || "").toLowerCase();
      const ca = conteoPorEntidad.get(ka) || 0;
      const cb = conteoPorEntidad.get(kb) || 0;
      if (cb !== ca) return cb - ca;
      const la = a.logoUrl || /bravo/i.test(a.name || "") ? 1 : 0;
      const lb = b.logoUrl || /bravo/i.test(b.name || "") ? 1 : 0;
      if (lb !== la) return lb - la;
      return String(a.name || "").localeCompare(String(b.name || ""), "es");
    });

    return {
      tiposSugeridos: tiposOrdenados,
      entidadesSugeridas: comerciales,
    };
  }, [entidades, products, tiposEntidad, tipoEntidadFiltro, TIPOS_NO_COMERCIALES]);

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

  const confirmarEliminarItemOrden = async (orden, idx, item) => {
    const nombre = item?.productName || "este artículo";
    const ok = await confirm(`¿Seguro que deseas borrar "${nombre}" de esta orden de compra?`, {
      confirmLabel: "Borrar",
      danger: true,
    });
    if (!ok) return;
    const nuevosItems = (orden.items || []).filter((_, i) => i !== idx);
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

  const limpiarFiltrosTienda = () => {
    setTipoEntidadFiltro(null);
    setEntidadFiltroId(null);
  };

  const seleccionarTipoFiltro = (tipo) => {
    setVista("catalogo");
    if (tipoEntidadFiltro && tipoEntidadFiltro.toLowerCase() === tipo.toLowerCase()) {
      setTipoEntidadFiltro(null);
      setEntidadFiltroId(null);
    } else {
      setTipoEntidadFiltro(tipo);
      setEntidadFiltroId(null);
    }
  };

  const seleccionarEntidadFiltro = (ent) => {
    const id = ent.docId || ent.id;
    setVista("catalogo");
    if (entidadFiltroId === id) {
      setEntidadFiltroId(null);
    } else {
      setEntidadFiltroId(id);
      if (ent.type) setTipoEntidadFiltro(ent.type);
    }
  };

  const hayFiltroActivo = Boolean(tipoEntidadFiltro || entidadFiltroId);

  return (
    <div>
      {vista !== "catalogo" && (
        <div className="despensa-store-topbar">
          <button
            type="button"
            onClick={() => setVista("catalogo")}
            className="despensa-store-back-btn"
          >
            <ArrowLeft size={13} /> Volver al catálogo
          </button>
        </div>
      )}

      {/* Franja de sugerencias y filtros estilo Google Imágenes (solo visible en catálogo, oculta en carrito/orden) */}
      {vista === "catalogo" && (tiposSugeridos.length > 0 || entidadesSugeridas.length > 0) && (
        <div className="despensa-store-suggest-wrap" aria-label="Filtros y sugerencias de negocios">
          <div className="despensa-store-chips-scroll">
            {/* Chip: Todos */}
            <button
              type="button"
              onClick={() => {
                setVista("catalogo");
                limpiarFiltrosTienda();
              }}
              className={`despensa-store-chip${!hayFiltroActivo && vista === "catalogo" ? " is-active" : ""}`}
            >
              <span className="despensa-store-chip-thumb is-icon">
                <Store size={14} />
              </span>
              <span className="despensa-store-chip-text">Todos</span>
            </button>

            {/* Chips de Tipos de Entidad (Supermercados, Restaurantes, Farmacias, Food Trucks...) */}
            {tiposSugeridos.map((item) => {
              const activo =
                Boolean(tipoEntidadFiltro) &&
                tipoEntidadFiltro.toLowerCase() === item.tipoLow &&
                !entidadFiltroId;
              const IconoTipo = iconoPorTipoNegocio(item.tipo);
              const entidadRep = item.entidades.find((e) => e.logoUrl || /bravo/i.test(e.name || "")) || null;
              return (
                <button
                  key={item.tipoLow}
                  type="button"
                  onClick={() => seleccionarTipoFiltro(item.tipo)}
                  className={`despensa-store-chip${activo ? " is-active" : ""}`}
                  title={`Filtrar por ${item.label}`}
                >
                  {entidadRep ? (
                    <EntidadLogoBadge
                      entidad={entidadRep}
                      size={24}
                      borderColor={activo ? "rgba(255,255,255,0.65)" : "var(--line)"}
                    />
                  ) : item.imagenMuestra ? (
                    <img
                      src={item.imagenMuestra}
                      alt=""
                      className="despensa-store-chip-img"
                      loading="lazy"
                    />
                  ) : (
                    <span className="despensa-store-chip-thumb is-icon">
                      <IconoTipo size={14} />
                    </span>
                  )}
                  <span className="despensa-store-chip-text">{item.label}</span>
                  {item.productosCount > 0 && (
                    <span className="despensa-mono despensa-store-chip-count">
                      {item.productosCount}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Separador visual entre categorías de negocio y negocios recomendados */}
            {tiposSugeridos.length > 0 && entidadesSugeridas.length > 0 && (
              <span className="despensa-store-chips-sep" aria-hidden="true" />
            )}

            {/* Chips visuales de negocios específicos (con logo/iniciales de Entidades) */}
            {entidadesSugeridas.map((ent) => {
              const id = ent.docId || ent.id;
              const activo = entidadFiltroId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => seleccionarEntidadFiltro(ent)}
                  className={`despensa-store-chip is-entity${activo ? " is-active" : ""}`}
                  title={`${ent.name}${ent.type ? ` · ${ent.type}` : ""}`}
                >
                  <EntidadLogoBadge
                    entidad={ent}
                    size={24}
                    borderColor={activo ? "rgba(255,255,255,0.7)" : "var(--line)"}
                  />
                  <span className="despensa-store-chip-text">{ent.name}</span>
                </button>
              );
            })}

            {/* Acceso rápido para agregar más negocios en Entidades */}
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate("entidades")}
                className="despensa-store-chip is-add-more"
                title="Administrar o agregar nuevos negocios en Entidades"
              >
                <span className="despensa-store-chip-thumb is-icon">
                  <Plus size={14} />
                </span>
                <span className="despensa-store-chip-text">Negocios</span>
              </button>
            )}
          </div>

          {hayFiltroActivo && (
            <div className="despensa-store-active-filter">
              <span>
                Mostrando:{" "}
                <strong>
                  {entidadFiltroId
                    ? entidadesSugeridas.find((e) => (e.docId || e.id) === entidadFiltroId)?.name ||
                      (entidades || []).find((e) => (e.docId || e.id) === entidadFiltroId)?.name ||
                      "Negocio"
                    : pluralizarTipoNegocio(tipoEntidadFiltro)}
                </strong>
              </span>
              <button
                type="button"
                onClick={limpiarFiltrosTienda}
                className="despensa-store-clear-btn"
              >
                <X size={12} /> Quitar filtro
              </button>
            </div>
          )}
        </div>
      )}

      <div style={{ display: vista === "catalogo" ? "block" : "none" }}>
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
          tipoEntidadFiltro={tipoEntidadFiltro}
          entidadFiltroId={entidadFiltroId}
          onLimpiarFiltroEntidad={limpiarFiltrosTienda}
        />
      </div>
      {vista === "agendar" ? (
        <AgendaSupermercado
          entidades={entidades}
          eventos={eventos}
          reportes={reportesSupermercado}
          diasCobro={diasCobro}
          ordenActiva={ordenActiva}
        />
      ) : vista === "orden" ? (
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
              const entidadOrden = resolverEntidadOrden(o, entidades, products);
              const tieneTarjeta = tieneTarjetaAfiliado(entidadOrden);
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
                    {entidadOrden && (
                      <button
                        type="button"
                        onClick={() =>
                          setTarjetaModal({
                            entidadId: entidadOrden.docId,
                            initialMode: tieneTarjeta ? "ver" : "editar",
                          })
                        }
                        title={
                          tieneTarjeta
                            ? `Mostrar ${entidadOrden.tarjetaAfiliado?.nombre || "tarjeta de afiliado"} en caja`
                            : `Asociar tarjeta de afiliado a ${entidadOrden.name}`
                        }
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "8px 13px",
                          fontSize: 12.5,
                          fontWeight: 600,
                          background: tieneTarjeta ? "var(--blue)" : "var(--blue-bg)",
                          color: tieneTarjeta ? "#fff" : "var(--blue)",
                          border: tieneTarjeta ? "none" : "1px solid var(--blue)",
                          borderRadius: 9,
                          cursor: "pointer",
                        }}
                      >
                        <CreditCard size={14} />
                        {tieneTarjeta
                          ? entidadOrden.tarjetaAfiliado?.nombre || "Tarjeta afiliado"
                          : "Asociar tarjeta"}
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

                  {/* Listado con Mapa Indoor cuando la compra presencial está activa */}
                  {esPresencial ? (
                    <ChecklistPresencialConMapa
                      orden={o}
                      productMap={productMap}
                      entidades={entidades}
                      onToggleItem={toggleCompradoItem}
                      onCambiarCantidad={cambiarCantidadItem}
                      onEliminarItem={confirmarEliminarItemOrden}
                    />
                  ) : (
                    <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 2 }}>
                      {items.length === 0 ? (
                        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", padding: "12px 6px" }}>
                          Esta orden todavía no tiene productos agregados.
                        </div>
                      ) : (
                        items.map((it, idx) => {
                          const producto = it.productId ? productMap.get(it.productId) : null;
                          const entidadProducto =
                            resolverEntidadProducto(producto, entidades) ||
                            resolverEntidadProducto({ tienda: it.tienda, urlReferencia: it.enlace }, entidades);
                          const imgSrc = it.imagenUrl || producto?.imageUrl || "";
                          const esImgExterna = Boolean(it.imagenUrl);
                          const qty = Math.max(1, parseInt(it.cantidad, 10) || 1);
                          const precioUnit = Number(it.precioUnitario) || 0;
                          return (
                            <SwipeableRow
                              key={`${o.id}-${idx}-${it.productId || it.productName}`}
                              direction="right"
                              borderRadius={10}
                              background="transparent"
                              deleteLabel="Borrar"
                              onDelete={() => confirmarEliminarItemOrden(o, idx, it)}
                            >
                              <div
                                className="despensa-orden-item-row"
                                style={{
                                  cursor: "default",
                                  background:
                                    idx % 2 === 1
                                      ? "color-mix(in srgb, var(--line-soft) 85%, var(--paper))"
                                      : undefined,
                                }}
                              >
                              <div style={{ position: "relative", flexShrink: 0 }}>
                                <div
                                  style={{
                                    width: 42,
                                    height: 42,
                                    borderRadius: 8,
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
                                {entidadProducto && (
                                  <EntidadLogoBadge
                                    entidad={entidadProducto}
                                    size={18}
                                    borderColor="var(--card)"
                                    style={{ position: "absolute", right: -4, bottom: -4, zIndex: 2 }}
                                  />
                                )}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div
                                  style={{
                                    fontSize: 15,
                                    fontWeight: 500,
                                    lineHeight: 1.25,
                                    color: "var(--ink)",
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
                                  style={{ minWidth: 24, textAlign: "center", fontSize: 14, fontWeight: 700, color: "var(--ink)" }}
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
                                  style={{ fontSize: 13.5, fontWeight: 700, minWidth: 78, textAlign: "right", flexShrink: 0, color: "var(--ink)" }}
                                >
                                  {formatMoney(precioUnit * qty)}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  confirmarEliminarItemOrden(o, idx, it);
                                }}
                                title={`Borrar ${it.productName} de la orden`}
                                aria-label={`Borrar ${it.productName} de la orden`}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  width: 30,
                                  height: 30,
                                  borderRadius: 8,
                                  flexShrink: 0,
                                  border: "1px solid var(--line)",
                                  background: "var(--card)",
                                  color: "var(--stamp)",
                                  cursor: "pointer",
                                }}
                              >
                                <Trash2 size={14} />
                              </button>
                              </div>
                            </SwipeableRow>
                          );
                        })
                      )}
                    </div>
                  )}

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

                  {/* Botón fijo abajo para pasar a caja en compra presencial */}
                  {esPresencial && items.length > 0 && (() => {
                    const listaCompleta = compradosCount === items.length;
                    const nombreTarjeta = entidadOrden?.tarjetaAfiliado?.nombre || "tarjeta de afiliado";
                    return (
                      <div style={{ position: "sticky", bottom: 12, zIndex: 15, marginTop: 14 }}>
                        <button
                          type="button"
                          onClick={() => {
                            if (entidadOrden && tieneTarjeta) {
                              setTarjetaModal({
                                entidadId: entidadOrden.docId,
                                initialMode: "ver",
                                checkoutOrdenId: o.id,
                              });
                            } else if (onOpenOrdenChecklist) {
                              onOpenOrdenChecklist(o.id, { iniciarPago: true });
                            } else {
                              onNavigate("ordenes-compra");
                            }
                          }}
                          style={{
                            width: "100%",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 8,
                            padding: "14px 16px",
                            fontSize: 14,
                            fontWeight: 700,
                            background: listaCompleta ? "var(--sage)" : tieneTarjeta ? "var(--blue)" : "var(--sage)",
                            color: "#fff",
                            border: "none",
                            borderRadius: 12,
                            cursor: "pointer",
                            boxShadow: listaCompleta
                              ? "0 6px 22px rgba(22, 163, 74, 0.35)"
                              : "0 4px 16px rgba(0,0,0,0.22)",
                            transition: "background-color 0.2s ease, box-shadow 0.2s ease",
                          }}
                        >
                          {tieneTarjeta ? <CreditCard size={17} /> : <Check size={17} />}
                          <span>
                            {tieneTarjeta
                              ? listaCompleta
                                ? `¡Lista completa! Pagar con ${nombreTarjeta}`
                                : `Pagar con ${nombreTarjeta}`
                              : listaCompleta
                              ? "¡Lista completa! Finalizar compra"
                              : "Finalizar compra"}
                          </span>
                        </button>
                      </div>
                    );
                  })()}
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
      ) : null}

      {vista !== "orden" &&
        typeof document !== "undefined" &&
        createPortal(
          <button
            type="button"
            className="despensa-store-cart-fab"
            onClick={() => setVista("orden")}
            title={
              totalItemsOrdenActiva > 0
                ? `Ver lista de compras (${totalItemsOrdenActiva})`
                : "Ver lista de compras"
            }
            aria-label={
              totalItemsOrdenActiva > 0
                ? `Abrir lista de compras con ${totalItemsOrdenActiva} productos`
                : "Abrir lista de compras"
            }
          >
            <ShoppingCart size={23} strokeWidth={2.2} />
            {totalItemsOrdenActiva > 0 && (
              <span className="despensa-mono despensa-store-cart-fab-badge">
                {totalItemsOrdenActiva > 99 ? "99+" : totalItemsOrdenActiva}
              </span>
            )}
          </button>,
          document.body
        )}

      {entidadTarjetaActiva && (
        <TarjetaAfiliadoModal
          entidad={entidadTarjetaActiva}
          initialMode={tarjetaModal?.initialMode || "ver"}
          onClose={() => setTarjetaModal(null)}
          checkoutFlow={
            tarjetaModal?.checkoutOrdenId
              ? {
                  onContinuarPago: () => {
                    const oid = tarjetaModal.checkoutOrdenId;
                    setTarjetaModal(null);
                    if (onOpenOrdenChecklist) {
                      onOpenOrdenChecklist(oid, { iniciarPago: true });
                    } else {
                      onNavigate("ordenes-compra");
                    }
                  },
                  onSeguirComprando: () => setTarjetaModal(null),
                }
              : null
          }
        />
      )}
    </div>
  );
}
