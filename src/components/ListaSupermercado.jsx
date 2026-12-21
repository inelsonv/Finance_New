import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ShoppingBasket,
  Plus,
  Minus,
  Check,
  Trash2,
  Pencil,
  ExternalLink,
  ClipboardPaste,
  RotateCcw,
  Send,
  X,
  AlertCircle,
  Search,
  Settings2,
  ClipboardCheck,
  CheckSquare,
  Square,
  ArrowRight,
} from "lucide-react";
import {
  addItemSupermercado,
  updateItemSupermercado,
  deleteItemSupermercado,
  importarItemsSupermercadoBatch,
  saveSupermercadoListConfig,
  addOrdenCompra,
} from "../lib/db";
import {
  SUPERMERCADOS_RD_URL_DEFAULT,
  CATEGORIAS_SUPERMERCADO,
  TIENDAS_SUPERMERCADO,
  LISTADO_COMPRA_ACTUAL,
  resolverImagenSupermercado,
  inferirCategoriaSupermercado,
  parsearTextoListaSupermercado,
} from "../lib/parseListaSupermercado";
import ProductoImagen from "./ProductoImagen.jsx";
import { confirm } from "../lib/confirm";

function fmtDOP(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return `RD$ ${v.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function emptyItemForm(tiendaDefault = "Bravo") {
  return {
    nombre: "",
    presentacion: "",
    cantidad: "1",
    precioUnitario: "",
    categoria: "Alimentos",
    tienda: tiendaDefault || "Bravo",
    enlace: "",
    imagenUrl: "",
    notas: "",
  };
}

export default function ListaSupermercado({
  items = [],
  config = null,
  onNavigate,
  onOpenOrdenChecklist,
}) {
  const urlLista = config?.url || SUPERMERCADOS_RD_URL_DEFAULT;
  const nombreLista = config?.nombre || "Listado de compras";
  const tiendaDefault = config?.tiendaDefault || "Bravo";

  const [filtroCategoria, setFiltroCategoria] = useState("Todas");
  const [busqueda, setBusqueda] = useState("");
  const [aviso, setAviso] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [seleccionadosIds, setSeleccionadosIds] = useState(() => new Set());

  // Modal agregar / editar item
  const [showItemModal, setShowItemModal] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [itemForm, setItemForm] = useState(() => emptyItemForm(tiendaDefault));

  // Modal pegar / importar desde SupermercadosRD
  const [showImportModal, setShowImportModal] = useState(false);
  const [textoImport, setTextoImport] = useState("");
  const [previewItems, setPreviewItems] = useState([]);
  const [reemplazarActual, setReemplazarActual] = useState(false);

  // Modal configurar enlace y nombre de lista
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [cfgUrl, setCfgUrl] = useState(urlLista);
  const [cfgNombre, setCfgNombre] = useState(nombreLista);
  const [cfgTienda, setCfgTienda] = useState(tiendaDefault);

  const mostrarAviso = (msg) => {
    setAviso(msg);
    setError(null);
    setTimeout(() => setAviso((prev) => (prev === msg ? null : prev)), 4500);
  };

  const resumen = useMemo(() => {
    const totalItems = items.length;
    const marcados = items.filter((i) => i.checked).length;
    const totalEstimado = items.reduce((s, i) => s + (Number(i.precioUnitario) || 0) * (Number(i.cantidad) || 1), 0);
    const totalMarcado = items
      .filter((i) => i.checked)
      .reduce((s, i) => s + (Number(i.precioUnitario) || 0) * (Number(i.cantidad) || 1), 0);
    const pendiente = Math.max(totalEstimado - totalMarcado, 0);
    const progresoPct = totalItems > 0 ? Math.round((marcados / totalItems) * 100) : 0;
    return { totalItems, marcados, totalEstimado, totalMarcado, pendiente, progresoPct };
  }, [items]);

  const categoriasDisponibles = useMemo(() => {
    const set = new Set(items.map((i) => i.categoria || "Otros"));
    return ["Todas", ...CATEGORIAS_SUPERMERCADO.filter((c) => set.has(c))];
  }, [items]);

  const itemsFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return items.filter((it) => {
      if (filtroCategoria !== "Todas" && (it.categoria || "Otros") !== filtroCategoria) return false;
      if (q) {
        const hay = `${it.nombre || ""} ${it.categoria || ""} ${it.tienda || ""} ${it.notas || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, filtroCategoria, busqueda]);

  const itemsSeleccionados = useMemo(
    () => items.filter((it) => seleccionadosIds.has(it.id)),
    [items, seleccionadosIds]
  );

  const totalSeleccionado = useMemo(
    () => itemsSeleccionados.reduce((s, i) => s + (Number(i.precioUnitario) || 0) * (Number(i.cantidad) || 1), 0),
    [itemsSeleccionados]
  );

  const todosVisiblesSeleccionados = useMemo(
    () => itemsFiltrados.length > 0 && itemsFiltrados.every((it) => seleccionadosIds.has(it.id)),
    [itemsFiltrados, seleccionadosIds]
  );

  const toggleSeleccionItem = (id) => {
    setSeleccionadosIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSeleccionarTodos = () => {
    setSeleccionadosIds((prev) => {
      const next = new Set(prev);
      if (todosVisiblesSeleccionados) {
        itemsFiltrados.forEach((it) => next.delete(it.id));
      } else {
        itemsFiltrados.forEach((it) => next.add(it.id));
      }
      return next;
    });
  };

  const limpiarSeleccion = () => setSeleccionadosIds(new Set());

  const abrirNuevo = () => {
    setEditItem(null);
    setItemForm(emptyItemForm(tiendaDefault));
    setError(null);
    setShowItemModal(true);
  };

  const abrirEditar = (item) => {
    setEditItem(item);
    setItemForm({
      nombre: item.nombre || "",
      presentacion: item.presentacion || "",
      cantidad: String(item.cantidad ?? 1),
      precioUnitario: item.precioUnitario != null && item.precioUnitario > 0 ? String(item.precioUnitario) : "",
      categoria: item.categoria || "Alimentos",
      tienda: item.tienda || tiendaDefault,
      enlace: item.enlace || "",
      imagenUrl: item.imagenUrl || "",
      notas: item.notas || "",
    });
    setError(null);
    setShowItemModal(true);
  };

  const handleGuardarItem = async (e) => {
    e.preventDefault();
    const nombre = itemForm.nombre.trim();
    if (!nombre) {
      setError("Escribe el nombre del producto.");
      return;
    }
    const payload = {
      nombre,
      presentacion: itemForm.presentacion.trim(),
      cantidad: Math.max(Number(itemForm.cantidad) || 1, 0.01),
      precioUnitario: Math.max(Number(itemForm.precioUnitario) || 0, 0),
      categoria: itemForm.categoria || inferirCategoriaSupermercado(nombre),
      tienda: itemForm.tienda || tiendaDefault,
      enlace: itemForm.enlace.trim(),
      imagenUrl: itemForm.imagenUrl.trim(),
      notas: itemForm.notas.trim(),
    };
    setBusy(true);
    try {
      if (editItem?.id) {
        await updateItemSupermercado(editItem.id, payload);
        mostrarAviso("Producto actualizado.");
      } else {
        await addItemSupermercado({ ...payload, checked: false });
        mostrarAviso("Producto agregado a tu lista de supermercado.");
      }
      setShowItemModal(false);
    } catch (err) {
      setError(err?.message || "No se pudo guardar el producto.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (item) => {
    try {
      await updateItemSupermercado(item.id, { checked: !item.checked });
    } catch (err) {
      setError(err?.message || "No se pudo actualizar el producto.");
    }
  };

  const handleQty = async (item, delta) => {
    const next = Number(((Number(item.cantidad) || 1) + delta).toFixed(2));
    if (next <= 0) {
      if (await confirm(`¿Quitar "${item.nombre}" de la lista?`)) {
        await deleteItemSupermercado(item.id);
      }
      return;
    }
    try {
      await updateItemSupermercado(item.id, { cantidad: next });
    } catch (err) {
      setError(err?.message || "No se pudo cambiar la cantidad.");
    }
  };

  const handleEliminar = async (item) => {
    if (!(await confirm(`¿Eliminar "${item.nombre}" de tu lista de supermercado?`))) return;
    try {
      await deleteItemSupermercado(item.id);
      mostrarAviso("Producto eliminado.");
    } catch (err) {
      setError(err?.message || "No se pudo eliminar.");
    }
  };

  const handleDesmarcarTodos = async () => {
    const marcados = items.filter((i) => i.checked);
    if (marcados.length === 0) return;
    setBusy(true);
    try {
      await Promise.all(marcados.map((i) => updateItemSupermercado(i.id, { checked: false })));
      mostrarAviso("Se desmarcaron todos los productos.");
    } catch (err) {
      setError(err?.message || "No se pudieron desmarcar los productos.");
    } finally {
      setBusy(false);
    }
  };

  const handleQuitarMarcados = async () => {
    const marcados = items.filter((i) => i.checked);
    if (marcados.length === 0) return;
    if (!(await confirm(`¿Quitar ${marcados.length} producto(s) ya comprados de la lista?`))) return;
    setBusy(true);
    try {
      await Promise.all(marcados.map((i) => deleteItemSupermercado(i.id)));
      mostrarAviso(`Se quitaron ${marcados.length} producto(s).`);
    } catch (err) {
      setError(err?.message || "No se pudieron quitar los productos.");
    } finally {
      setBusy(false);
    }
  };

  const construirItemsOrden = (fuente) =>
    fuente.map((i) => ({
      productId: null,
      productName: i.nombre,
      presentacion: i.presentacion || "",
      cantidad: Number(i.cantidad) || 1,
      precioUnitario: Number(i.precioUnitario) || 0,
      imagenUrl: resolverImagenSupermercado(i) || "",
      enlace: i.enlace || "",
      codigoRef: i.codigoRef || "",
      comprado: false,
    }));

  const handleCrearOrden = async ({ irAChecklist = false } = {}) => {
    const fuente =
      itemsSeleccionados.length > 0
        ? itemsSeleccionados
        : items.filter((i) => !i.checked).length > 0
          ? items.filter((i) => !i.checked)
          : items;
    if (fuente.length === 0) return;

    const totalFuente = fuente.reduce(
      (s, i) => s + (Number(i.precioUnitario) || 0) * (Number(i.cantidad) || 1),
      0
    );
    const accionTxt = irAChecklist
      ? `¿Crear una orden de compra con ${fuente.length} producto(s) (${fmtDOP(totalFuente)}) y abrir el checklist ahora?`
      : `¿Crear una orden de compra en borrador con ${fuente.length} producto(s) (${fmtDOP(totalFuente)})?`;
    if (!(await confirm(accionTxt, { confirmText: irAChecklist ? "Ir al checklist" : "Crear orden" }))) return;

    setBusy(true);
    try {
      const ordenItems = construirItemsOrden(fuente);
      const res = await addOrdenCompra({
        items: ordenItems,
        proveedorNombre: tiendaDefault,
        notas: `Replicada desde ${nombreLista} (${urlLista})`,
        categoriaGasto: "Supermercado",
        estado: irAChecklist ? "Compra presencial" : "Borrador",
        modalidad: irAChecklist ? "Presencial" : null,
      });
      limpiarSeleccion();
      mostrarAviso(
        irAChecklist
          ? `Orden ${res.folio} lista. Abriendo checklist con ${ordenItems.length} producto(s)…`
          : `Orden de compra ${res.folio} creada con ${ordenItems.length} producto(s).`
      );
      if (irAChecklist && onOpenOrdenChecklist) {
        onOpenOrdenChecklist(res.id);
      } else if (onNavigate) {
        onNavigate("ordenes-compra");
      }
    } catch (err) {
      setError(err?.message || "No se pudo crear la orden de compra.");
    } finally {
      setBusy(false);
    }
  };

  const handleProcesarTextoImport = () => {
    const parsed = parsearTextoListaSupermercado(textoImport, tiendaDefault);
    setPreviewItems(parsed);
    if (parsed.length === 0) {
      setError("No se detectaron productos en el texto pegado. Pega un producto por línea.");
    } else {
      setError(null);
    }
  };

  const handleConfirmarImport = async () => {
    const validos = previewItems.filter((it) => it.nombre && it.nombre.trim());
    if (validos.length === 0) return;
    setBusy(true);
    try {
      if (reemplazarActual && items.length > 0) {
        await Promise.all(items.map((it) => deleteItemSupermercado(it.id)));
      }
      await importarItemsSupermercadoBatch(validos);
      setShowImportModal(false);
      setTextoImport("");
      setPreviewItems([]);
      setReemplazarActual(false);
      mostrarAviso(`Se importaron ${validos.length} producto(s) a tu lista de supermercado.`);
    } catch (err) {
      setError(err?.message || "No se pudieron importar los productos.");
    } finally {
      setBusy(false);
    }
  };

  const handleRestaurarListadoArchivo = async () => {
    const ok = await confirm(
      `¿Reemplazar tu lista actual por los ${LISTADO_COMPRA_ACTUAL.length} productos del archivo cargado (RD$ 3,028.00)?`,
      { confirmText: "Cargar archivo" }
    );
    if (!ok) return;
    setBusy(true);
    try {
      if (items.length > 0) {
        await Promise.all(items.map((it) => deleteItemSupermercado(it.id)));
      }
      await importarItemsSupermercadoBatch(LISTADO_COMPRA_ACTUAL);
      setShowImportModal(false);
      mostrarAviso(`Se cargaron ${LISTADO_COMPRA_ACTUAL.length} productos del archivo.`);
    } catch (err) {
      setError(err?.message || "No se pudo cargar el archivo.");
    } finally {
      setBusy(false);
    }
  };

  const handleGuardarConfig = async (e) => {
    e.preventDefault();
    const urlLimpia = cfgUrl.trim() || SUPERMERCADOS_RD_URL_DEFAULT;
    if (!/^https?:\/\//i.test(urlLimpia)) {
      setError("El enlace debe comenzar con https://");
      return;
    }
    setBusy(true);
    try {
      await saveSupermercadoListConfig({
        url: urlLimpia,
        nombre: cfgNombre.trim() || "Lista de supermercado",
        tiendaDefault: cfgTienda || "Bravo",
      });
      setShowConfigModal(false);
      mostrarAviso("Configuración de la lista guardada.");
    } catch (err) {
      setError(err?.message || "No se pudo guardar la configuración.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      style={{
        background: "var(--card)",
        border: "1px solid var(--line)",
        borderRadius: 12,
        padding: 16,
        marginBottom: 22,
      }}
    >
      {/* Cabecera */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div style={{ minWidth: 0 }}>
          <h3 className="despensa-tab-font" style={{ margin: 0, fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
            <ShoppingBasket size={18} style={{ color: "var(--sage)", flexShrink: 0 }} />
            <span>{nombreLista}</span>
          </h3>
          <p style={{ margin: "3px 0 0", fontSize: 12, color: "var(--ink-soft)" }}>
            Replica y gestiona tu compra de SupermercadosRD con precios, cantidades y progreso en tiempo real.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
          <a
            href={urlLista}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "7px 11px",
              fontSize: 12,
              fontWeight: 500,
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--paper)",
              color: "var(--ink)",
              textDecoration: "none",
            }}
          >
            <ExternalLink size={13} /> Abrir en SupermercadosRD
          </a>
          <button
            type="button"
            onClick={() => {
              setCfgUrl(urlLista);
              setCfgNombre(nombreLista);
              setCfgTienda(tiendaDefault);
              setError(null);
              setShowConfigModal(true);
            }}
            title="Editar enlace y nombre de lista"
            style={{
              display: "inline-flex",
              alignItems: "center",
              padding: "7px 9px",
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--paper)",
              color: "var(--ink-soft)",
              cursor: "pointer",
            }}
          >
            <Settings2 size={14} />
          </button>
          <button
            type="button"
            onClick={() => {
              setTextoImport("");
              setPreviewItems([]);
              setError(null);
              setShowImportModal(true);
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 12px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 8,
              border: "1px solid var(--sage)",
              background: "var(--sage-bg)",
              color: "var(--sage)",
              cursor: "pointer",
            }}
          >
            <ClipboardPaste size={13} /> Pegar / Importar lista
          </button>
          <button
            type="button"
            onClick={abrirNuevo}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "7px 12px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 8,
              border: "none",
              background: "var(--sage)",
              color: "#fff",
              cursor: "pointer",
            }}
          >
            <Plus size={14} /> Agregar
          </button>
        </div>
      </div>

      {/* Avisos */}
      {aviso && (
        <div
          style={{
            marginBottom: 12,
            padding: "8px 12px",
            borderRadius: 8,
            background: "var(--sage-bg)",
            border: "1px solid var(--sage)",
            color: "var(--sage)",
            fontSize: 12,
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Check size={14} /> {aviso}
        </div>
      )}
      {error && !showItemModal && !showImportModal && !showConfigModal && (
        <div
          style={{
            marginBottom: 12,
            padding: "8px 12px",
            borderRadius: 8,
            background: "var(--stamp-bg)",
            border: "1px solid var(--stamp)",
            color: "var(--stamp)",
            fontSize: 12,
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <AlertCircle size={14} /> {error}
        </div>
      )}

      {/* Resumen / barra de progreso */}
      {items.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, marginBottom: 10 }}>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 9, padding: "8px 11px" }}>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Total estimado ({resumen.totalItems})</div>
              <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)" }}>{fmtDOP(resumen.totalEstimado)}</div>
            </div>
            <div style={{ background: itemsSeleccionados.length > 0 ? "var(--sage-bg)" : "var(--paper)", border: itemsSeleccionados.length > 0 ? "1px solid var(--sage)" : "1px solid var(--line)", borderRadius: 9, padding: "8px 11px" }}>
              <div style={{ fontSize: 10.5, color: itemsSeleccionados.length > 0 ? "var(--sage)" : "var(--ink-soft)" }}>Seleccionados ({itemsSeleccionados.length}/{resumen.totalItems})</div>
              <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: itemsSeleccionados.length > 0 ? "var(--sage)" : "var(--ink)" }}>{fmtDOP(totalSeleccionado)}</div>
            </div>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 9, padding: "8px 11px" }}>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Pendiente</div>
              <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--stamp)" }}>{fmtDOP(resumen.pendiente)}</div>
            </div>
          </div>

          {/* Flujo guiado en 3 pasos */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
              padding: "9px 11px",
              borderRadius: 9,
              border: "1px solid var(--line)",
              background: "var(--paper)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11.5, color: "var(--ink-soft)" }}>
              <span style={{ fontWeight: 700, color: itemsSeleccionados.length > 0 ? "var(--sage)" : "var(--ink)" }}>1. Selecciona</span>
              <ArrowRight size={11} />
              <span style={{ fontWeight: 600 }}>2. Orden de compra</span>
              <ArrowRight size={11} />
              <span style={{ fontWeight: 600 }}>3. Checklist</span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={toggleSeleccionarTodos}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "6px 10px",
                  fontSize: 11.5,
                  fontWeight: 600,
                  borderRadius: 7,
                  border: todosVisiblesSeleccionados ? "1px solid var(--sage)" : "1px solid var(--line)",
                  background: todosVisiblesSeleccionados ? "var(--sage-bg)" : "var(--card)",
                  color: todosVisiblesSeleccionados ? "var(--sage)" : "var(--ink)",
                  cursor: "pointer",
                }}
              >
                {todosVisiblesSeleccionados ? <CheckSquare size={13} /> : <Square size={13} />}
                {todosVisiblesSeleccionados ? `Quitar selección (${itemsFiltrados.length})` : `Seleccionar todos (${itemsFiltrados.length})`}
              </button>

              {itemsSeleccionados.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCrearOrden({ irAChecklist: false })}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "6px 11px",
                      fontSize: 11.5,
                      fontWeight: 600,
                      borderRadius: 7,
                      border: "1px solid var(--sage)",
                      background: "var(--card)",
                      color: "var(--sage)",
                      cursor: busy ? "wait" : "pointer",
                    }}
                  >
                    <Send size={12} /> Crear orden ({itemsSeleccionados.length})
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCrearOrden({ irAChecklist: true })}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "6px 12px",
                      fontSize: 11.5,
                      fontWeight: 700,
                      borderRadius: 7,
                      border: "none",
                      background: "var(--sage)",
                      color: "#fff",
                      cursor: busy ? "wait" : "pointer",
                    }}
                  >
                    <ClipboardCheck size={13} /> Orden + Checklist
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Filtros y búsqueda */}
      {items.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
            {categoriasDisponibles.map((cat) => {
              const active = filtroCategoria === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFiltroCategoria(cat)}
                  style={{
                    padding: "4px 10px",
                    fontSize: 11.5,
                    fontWeight: active ? 700 : 500,
                    borderRadius: 7,
                    border: active ? "1.5px solid var(--sage)" : "1px solid var(--line)",
                    background: active ? "var(--sage-bg)" : "var(--paper)",
                    color: active ? "var(--sage)" : "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  {cat}
                </button>
              );
            })}
          </div>
          <div style={{ position: "relative", minWidth: 180, flex: "1 1 180px", maxWidth: 260 }}>
            <Search size={13} style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", color: "var(--ink-soft)" }} />
            <input
              type="text"
              placeholder="Buscar producto…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              style={{
                width: "100%",
                padding: "6px 9px 6px 28px",
                fontSize: 12,
                borderRadius: 7,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                color: "var(--ink)",
              }}
            />
          </div>
        </div>
      )}

      {/* Lista o estado vacío honesto */}
      {items.length === 0 ? (
        <div
          style={{
            background: "var(--paper)",
            border: "1px dashed var(--line)",
            borderRadius: 10,
            padding: "1.6rem 1.2rem",
            textAlign: "center",
          }}
        >
          <ShoppingBasket size={26} style={{ color: "var(--sage)", opacity: 0.75, marginBottom: 8 }} />
          <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)", marginBottom: 4 }}>
            Lista lista para replicar tu compra de SupermercadosRD
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-soft)", maxWidth: 520, margin: "0 auto 14px", lineHeight: 1.45 }}>
            Como <strong>supermercadosrd.com</strong> bloquea la lectura automática desde servidores externos, abre tu lista en el navegador, copia los productos y pulsa <strong>Pegar / Importar lista</strong> para replicarla completa aquí en segundos (con cantidades, precios y categorías).
          </div>
          <div style={{ display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
            <a
              href={urlLista}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "8px 13px",
                fontSize: 12,
                fontWeight: 500,
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--ink)",
                textDecoration: "none",
              }}
            >
              <ExternalLink size={13} /> 1. Abrir lista #1623
            </a>
            <button
              type="button"
              onClick={() => {
                setTextoImport("");
                setPreviewItems([]);
                setError(null);
                setShowImportModal(true);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                fontSize: 12,
                fontWeight: 600,
                borderRadius: 8,
                border: "none",
                background: "var(--sage)",
                color: "#fff",
                cursor: "pointer",
              }}
            >
              <ClipboardPaste size={13} /> 2. Pegar e importar aquí
            </button>
          </div>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {itemsFiltrados.map((item) => {
              const subtotal = (Number(item.precioUnitario) || 0) * (Number(item.cantidad) || 1);
              const seleccionado = seleccionadosIds.has(item.id);
              return (
                <div
                  key={item.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "9px 11px",
                    borderRadius: 9,
                    border: seleccionado ? "1.5px solid var(--sage)" : "1px solid var(--line)",
                    background: seleccionado ? "var(--sage-bg)" : item.checked ? "var(--line-soft)" : "var(--paper)",
                    opacity: !seleccionado && item.checked ? 0.75 : 1,
                    flexWrap: "wrap",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => toggleSeleccionItem(item.id)}
                    aria-label={seleccionado ? "Quitar de la orden" : "Seleccionar para la orden"}
                    title={seleccionado ? "Seleccionado para orden de compra" : "Seleccionar para orden de compra"}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      border: seleccionado ? "none" : "1.5px solid var(--muted-line)",
                      background: seleccionado ? "var(--sage)" : "var(--card)",
                      color: "#fff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                      flexShrink: 0,
                      padding: 0,
                    }}
                  >
                    {seleccionado && <Check size={13} strokeWidth={3} />}
                  </button>

                  {(() => {
                    const imgSrc = resolverImagenSupermercado(item);
                    const thumb = (
                      <div
                        style={{
                          width: 50,
                          height: 50,
                          borderRadius: 8,
                          background: "#ffffff",
                          border: "1px solid var(--line)",
                          padding: 3,
                          flexShrink: 0,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          overflow: "hidden",
                        }}
                      >
                        <ProductoImagen
                          src={imgSrc}
                          alt={item.nombre}
                          fit="contain"
                          fallback={<ShoppingBasket size={20} style={{ color: "var(--ink-soft)", opacity: 0.4 }} />}
                        />
                      </div>
                    );
                    return item.enlace ? (
                      <a
                        href={item.enlace}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir producto en SupermercadosRD"
                        style={{ flexShrink: 0, display: "block" }}
                      >
                        {thumb}
                      </a>
                    ) : (
                      thumb
                    );
                  })()}

                  <div style={{ flex: "1 1 160px", minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: "var(--ink)",
                        textDecoration: item.checked ? "line-through" : "none",
                        wordBreak: "break-word",
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        flexWrap: "wrap",
                      }}
                    >
                      <span>{item.nombre}</span>
                      {item.enlace && (
                        <a
                          href={item.enlace}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Ver producto en SupermercadosRD"
                          style={{ color: "var(--sage)", display: "inline-flex", alignItems: "center" }}
                        >
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)", display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                      {item.presentacion && <span style={{ fontWeight: 500, color: "var(--ink)" }}>{item.presentacion}</span>}
                      <span>{item.presentacion ? "· " : ""}{item.categoria || "Otros"}</span>
                      {item.tienda && <span>· {item.tienda}</span>}
                      {Number(item.precioUnitario) > 0 && Number(item.cantidad) > 1 && (
                        <span className="despensa-mono">· {fmtDOP(item.precioUnitario)} c/u</span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => handleQty(item, -1)}
                      style={{ width: 24, height: 24, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", borderRadius: 6, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                    >
                      <Minus size={12} />
                    </button>
                    <span className="despensa-mono" style={{ fontSize: 12.5, minWidth: 22, textAlign: "center", fontWeight: 600 }}>
                      {item.cantidad}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleQty(item, 1)}
                      style={{ width: 24, height: 24, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", borderRadius: 6, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                    >
                      <Plus size={12} />
                    </button>
                  </div>

                  <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 700, minWidth: 84, textAlign: "right", color: "var(--ink)" }}>
                    {subtotal > 0 ? fmtDOP(subtotal) : "—"}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 3, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => abrirEditar(item)}
                      title="Editar"
                      style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 4 }}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEliminar(item)}
                      title="Eliminar"
                      style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 4 }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {resumen.marcados > 0 && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDesmarcarTodos}
                    style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "6px 10px", fontSize: 11.5, borderRadius: 7, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}
                  >
                    <RotateCcw size={12} /> Desmarcar todos
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleQuitarMarcados}
                    style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "6px 10px", fontSize: 11.5, borderRadius: 7, border: "1px solid var(--stamp)", background: "var(--stamp-bg)", color: "var(--stamp)", cursor: "pointer" }}
                  >
                    <Trash2 size={12} /> Quitar comprados ({resumen.marcados})
                  </button>
                </>
              )}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleCrearOrden({ irAChecklist: false })}
                style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 12px", fontSize: 11.5, fontWeight: 600, borderRadius: 7, border: "1px solid var(--sage)", background: "var(--card)", color: "var(--sage)", cursor: busy ? "wait" : "pointer" }}
              >
                <Send size={12} /> {itemsSeleccionados.length > 0 ? `Crear orden (${itemsSeleccionados.length})` : "Crear orden con todos"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleCrearOrden({ irAChecklist: true })}
                style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 12px", fontSize: 11.5, fontWeight: 700, borderRadius: 7, border: "none", background: "var(--sage)", color: "#fff", cursor: busy ? "wait" : "pointer" }}
              >
                <ClipboardCheck size={13} /> {itemsSeleccionados.length > 0 ? `Pasar al checklist (${itemsSeleccionados.length})` : "Pasar todos al checklist"}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Modal Agregar / Editar */}
      {showItemModal &&
        createPortal(
          <div
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1300, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
            onClick={() => !busy && setShowItemModal(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ width: "100%", maxWidth: 440, background: "var(--card)", border: "1px solid var(--line)", borderRadius: 14, padding: 18, color: "var(--ink)" }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>
                  {editItem ? "Editar producto" : "Agregar producto"}
                </h3>
                <button type="button" onClick={() => setShowItemModal(false)} style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer" }}>
                  <X size={18} />
                </button>
              </div>
              <form onSubmit={handleGuardarItem} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Producto</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Arroz Campos Selecto 10 lb"
                    value={itemForm.nombre}
                    onChange={(e) => setItemForm((f) => ({ ...f, nombre: e.target.value }))}
                    style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Cantidad</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={itemForm.cantidad}
                      onChange={(e) => setItemForm((f) => ({ ...f, cantidad: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Precio unitario (RD$)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={itemForm.precioUnitario}
                      onChange={(e) => setItemForm((f) => ({ ...f, precioUnitario: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Categoría</label>
                    <select
                      value={itemForm.categoria}
                      onChange={(e) => setItemForm((f) => ({ ...f, categoria: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    >
                      {CATEGORIAS_SUPERMERCADO.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Supermercado</label>
                    <select
                      value={itemForm.tienda}
                      onChange={(e) => setItemForm((f) => ({ ...f, tienda: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    >
                      {TIENDAS_SUPERMERCADO.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Presentación (opcional)</label>
                    <input
                      type="text"
                      placeholder="Ej. 30 und, 12 rollos"
                      value={itemForm.presentacion}
                      onChange={(e) => setItemForm((f) => ({ ...f, presentacion: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Enlace producto (opcional)</label>
                    <input
                      type="url"
                      placeholder="https://supermercadosrd.com/..."
                      value={itemForm.enlace}
                      onChange={(e) => setItemForm((f) => ({ ...f, enlace: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>URL imagen del producto (opcional)</label>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={itemForm.imagenUrl}
                    onChange={(e) => setItemForm((f) => ({ ...f, imagenUrl: e.target.value }))}
                    style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  />
                </div>
                {error && (
                  <div style={{ fontSize: 12, color: "var(--stamp)", background: "var(--stamp-bg)", padding: "7px 10px", borderRadius: 7 }}>{error}</div>
                )}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                  <button type="button" onClick={() => setShowItemModal(false)} style={{ padding: "8px 13px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={busy} style={{ padding: "8px 16px", fontSize: 12.5, fontWeight: 700, borderRadius: 8, border: "none", background: "var(--sage)", color: "#fff", cursor: "pointer" }}>
                    {busy ? "Guardando…" : "Guardar"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Pegar / Importar lista desde SupermercadosRD */}
      {showImportModal &&
        createPortal(
          <div
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1300, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
            onClick={() => !busy && setShowImportModal(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ width: "100%", maxWidth: 560, maxHeight: "88vh", overflowY: "auto", background: "var(--card)", border: "1px solid var(--line)", borderRadius: 14, padding: 18, color: "var(--ink)" }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 7 }}>
                  <ClipboardPaste size={17} style={{ color: "var(--sage)" }} /> Pegar / Importar lista
                </h3>
                <button type="button" onClick={() => setShowImportModal(false)} style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer" }}>
                  <X size={18} />
                </button>
              </div>
              <p style={{ margin: "0 0 10px", fontSize: 12, color: "var(--ink-soft)", lineHeight: 1.45 }}>
                Abre <a href={urlLista} target="_blank" rel="noopener noreferrer" style={{ color: "var(--sage)", fontWeight: 600 }}>{urlLista}</a> en tu navegador, copia los productos y pégalos abajo. Detecta nombres, cantidades (<code>2x</code>), supermercado y precios (<code>RD$ 125.00</code>).
              </p>

              <textarea
                rows={6}
                placeholder={"Ejemplo:\n2x Leche Listamilk 1L - RD$ 78.00\nArroz Campos 10 lb RD$ 345.00\nPechuga de pollo 2 lb\nPapel higiénico 12 rollos - RD$ 290.00"}
                value={textoImport}
                onChange={(e) => setTextoImport(e.target.value)}
                style={{ width: "100%", padding: 10, fontSize: 12.5, borderRadius: 9, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", fontFamily: "inherit", resize: "vertical" }}
              />

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--ink-soft)", cursor: "pointer" }}>
                  <input type="checkbox" checked={reemplazarActual} onChange={(e) => setReemplazarActual(e.target.checked)} />
                  Reemplazar la lista actual
                </label>
                <button
                  type="button"
                  onClick={handleProcesarTextoImport}
                  style={{ padding: "7px 14px", fontSize: 12, fontWeight: 600, borderRadius: 8, border: "1px solid var(--sage)", background: "var(--sage-bg)", color: "var(--sage)", cursor: "pointer" }}
                >
                  Analizar productos
                </button>
              </div>

              {error && (
                <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)", background: "var(--stamp-bg)", padding: "7px 10px", borderRadius: 7 }}>
                  {error}
                </div>
              )}

              {previewItems.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Vista previa ({previewItems.length} producto(s) detectado(s)):
                  </div>
                  <div style={{ maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 5, border: "1px solid var(--line)", borderRadius: 9, padding: 8, background: "var(--paper)" }}>
                    {previewItems.map((it, idx) => (
                      <div key={idx} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                        <input
                          type="text"
                          value={it.nombre}
                          onChange={(e) => setPreviewItems((prev) => prev.map((x, i) => (i === idx ? { ...x, nombre: e.target.value } : x)))}
                          style={{ flex: 1, padding: "4px 6px", fontSize: 12, borderRadius: 5, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)" }}
                        />
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={it.cantidad}
                          onChange={(e) => setPreviewItems((prev) => prev.map((x, i) => (i === idx ? { ...x, cantidad: Math.max(Number(e.target.value) || 1, 0.01) } : x)))}
                          style={{ width: 52, padding: "4px 6px", fontSize: 12, borderRadius: 5, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", textAlign: "center" }}
                        />
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="RD$"
                          value={it.precioUnitario || ""}
                          onChange={(e) => setPreviewItems((prev) => prev.map((x, i) => (i === idx ? { ...x, precioUnitario: Math.max(Number(e.target.value) || 0, 0) } : x)))}
                          style={{ width: 78, padding: "4px 6px", fontSize: 12, borderRadius: 5, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", textAlign: "right" }}
                        />
                        <button
                          type="button"
                          onClick={() => setPreviewItems((prev) => prev.filter((_, i) => i !== idx))}
                          style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 2 }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRestaurarListadoArchivo}
                  style={{ padding: "8px 12px", fontSize: 12, fontWeight: 500, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}
                >
                  Cargar archivo guardado ({LISTADO_COMPRA_ACTUAL.length})
                </button>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" onClick={() => setShowImportModal(false)} style={{ padding: "8px 13px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={busy || previewItems.length === 0}
                    onClick={handleConfirmarImport}
                    style={{ padding: "8px 16px", fontSize: 12.5, fontWeight: 700, borderRadius: 8, border: "none", background: previewItems.length > 0 ? "var(--sage)" : "var(--muted-line)", color: "#fff", cursor: previewItems.length > 0 ? "pointer" : "not-allowed" }}
                  >
                    {busy ? "Importando…" : `Importar ${previewItems.length > 0 ? `(${previewItems.length})` : ""}`}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Configurar Enlace SupermercadosRD */}
      {showConfigModal &&
        createPortal(
          <div
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1300, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
            onClick={() => !busy && setShowConfigModal(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ width: "100%", maxWidth: 420, background: "var(--card)", border: "1px solid var(--line)", borderRadius: 14, padding: 18, color: "var(--ink)" }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>Configurar lista</h3>
                <button type="button" onClick={() => setShowConfigModal(false)} style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer" }}>
                  <X size={18} />
                </button>
              </div>
              <form onSubmit={handleGuardarConfig} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Nombre</label>
                  <input
                    type="text"
                    value={cfgNombre}
                    onChange={(e) => setCfgNombre(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Enlace de SupermercadosRD</label>
                  <input
                    type="url"
                    value={cfgUrl}
                    onChange={(e) => setCfgUrl(e.target.value)}
                    placeholder="https://supermercadosrd.com/lists/1623"
                    style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Supermercado por defecto</label>
                  <select
                    value={cfgTienda}
                    onChange={(e) => setCfgTienda(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  >
                    {TIENDAS_SUPERMERCADO.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                {error && (
                  <div style={{ fontSize: 12, color: "var(--stamp)", background: "var(--stamp-bg)", padding: "7px 10px", borderRadius: 7 }}>{error}</div>
                )}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                  <button type="button" onClick={() => setShowConfigModal(false)} style={{ padding: "8px 13px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={busy} style={{ padding: "8px 16px", fontSize: 12.5, fontWeight: 700, borderRadius: 8, border: "none", background: "var(--sage)", color: "#fff", cursor: "pointer" }}>
                    {busy ? "Guardando…" : "Guardar"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
