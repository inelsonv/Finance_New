import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Minus, Trash2, Search, X, Image as ImageIcon, Camera, Package, Clock, Sparkles, ShoppingCart, ScanLine, Link as LinkIcon, UtensilsCrossed, Pill, MessageCircle, Send, RotateCcw, Store, Check, ChevronLeft, ChevronRight, RefreshCw, Bell } from "lucide-react";
import {
  addProduct,
  deleteProduct,
  updateProductPrice,
  updateProducto,
  addOrdenCompra,
  agregarItemABorrador,
  agregarItemsABorrador,
  uploadProductImage,
  uploadProductImageFromUrl,
  removeProductImage,
  extraerProductoDeUrl,
  buscarYExtraerProducto,
  setProductImageUrl,
  addEntidad,
  registrarPedidoFarmacia,
  saveBravoSyncConfig,
} from "../lib/db";
import { diasRestantesProducto, unidadesRestantesProducto, ajustarInventarioProducto, diasTranscurridosDesde, todayStr, formatWhatsappUrl, construirMensajePedidoFarmacia, FARMACIA_LOS_HIDALGOS } from "../lib/inventario";
import { calcularSugerenciasRecompra } from "../lib/recomendaciones";
import { confirm } from "../lib/confirm";
import BarcodeScanner from "./BarcodeScanner.jsx";
import ComprasProrateadas from "./ComprasProrateadas.jsx";
import ProductoImagen from "./ProductoImagen.jsx";
import { buscarImagenParaProducto, buscarProductosSupermercadosRd, buscarPrecioParaProducto, formatearPrecioRD, obtenerCatalogoBravo, resolverImagenesProductos, normalizarTexto } from "../lib/supermercadosRd";

const CATEGORIES = ["Limpieza", "Higiene personal", "Alimentos", "Bebidas", "Otros"];
const UNITS = ["unidad", "kg", "g", "l", "ml", "paquete", "rollo"];

async function buscarProductoPorCodigo(codigo) {
  for (const host of ["world.openfoodfacts.org", "world.openfoodfacts.net"]) {
    try {
      const res = await fetch(`https://${host}/api/v2/product/${codigo}.json`);
      if (!res.ok) continue;
      const data = await res.json();
      if (data.status !== 1 || !data.product) continue;
      const p = data.product;
      const nombre = [p.product_name, p.brands].filter(Boolean).join(" - ");
      return { nombre: nombre || p.generic_name || null, imagen: p.image_front_small_url || p.image_url || null };
    } catch {
      // Prueba siguiente espejo
    }
  }
  return null;
}

export default function Catalogo({ products, entidades, historialCompras, ordenesCompra, onNavigate, categoriasGasto, comprasProrateadas, focusProductId, onClearFocus, bravoSyncConfig = null, onSincronizarBravoAhora, bravoSyncBusy = false, notifEmailConfig = null, userEmail = "" }) {
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: "", category: CATEGORIES[0], unit: UNITS[0], price: "", codigoBarras: "" });
  const [productoUrl, setProductoUrl] = useState("");
  const [importandoUrl, setImportandoUrl] = useState(false);
  const [importarUrlMsg, setImportarUrlMsg] = useState(null);

  // Si se abre desde una notificación de inventario, enfoca el producto y abre su panel
  useEffect(() => {
    if (!focusProductId) return;
    const target = (products || []).find((p) => p.id === focusProductId);
    if (target) {
      openConfig(target);
      setTimeout(() => {
        const el = document.getElementById(`producto-card-${target.id}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 150);
    }
  }, [focusProductId, products]);
  const [imagenPendienteUrl, setImagenPendienteUrl] = useState(null);
  const [imagenesCandidatas, setImagenesCandidatas] = useState([]);
  const [urlReferenciaGuardada, setUrlReferenciaGuardada] = useState(null);
  const [nombreBusqueda, setNombreBusqueda] = useState("");
  const [buscandoPorNombre, setBuscandoPorNombre] = useState(false);

  const handleAutoBuscarFoto = async (p) => {
    setUploadingId(p.id);
    try {
      const infoBravo = buscarPrecioParaProducto(p.name);
      let cambios = [];

      if (infoBravo?.imagenUrl && !p.imageUrl) {
        await uploadProductImageFromUrl(p.id, infoBravo.imagenUrl).catch(() => setProductImageUrl(p.id, infoBravo.imagenUrl));
        cambios.push("foto");
      }
      if (infoBravo?.precio && (!p.price || Number(p.price) === 0)) {
        await updateProductPrice(p.id, infoBravo.precio);
        cambios.push(`precio Bravo ${formatearPrecioRD(infoBravo.precio)}`);
      }

      if (cambios.length === 0) {
        const resultados = await buscarProductosSupermercadosRd(p.name);
        const primero = resultados?.[0];
        if (primero?.imagenUrl && !p.imageUrl) {
          await uploadProductImageFromUrl(p.id, primero.imagenUrl).catch(() => setProductImageUrl(p.id, primero.imagenUrl));
          cambios.push("foto");
        } else if (!p.imageUrl) {
          const img = await buscarImagenParaProducto(p.name);
          if (img) {
            await uploadProductImageFromUrl(p.id, img).catch(() => setProductImageUrl(p.id, img));
            cambios.push("foto");
          }
        }
        if (primero?.precio && Number(primero.precio) > 0 && (!p.price || Number(p.price) === 0)) {
          await updateProductPrice(p.id, Number(primero.precio));
          cambios.push(`precio ${formatearPrecioRD(primero.precio)}`);
        }
      }

      if (cambios.length > 0) {
        setScanMsg({ tipo: "ok", texto: `Se actualizó ${cambios.join(" y ")} para "${p.name}".` });
      } else {
        setScanMsg({ tipo: "info", texto: `No se encontró foto o precio nuevo para "${p.name}". Puedes subirla o pegar su URL.` });
      }
    } catch (err) {
      setScanMsg({ tipo: "error", texto: "Error buscando datos para el producto." });
    } finally {
      setUploadingId(null);
    }
  };

  const handleImportarDesdeUrl = async () => {
    if (!productoUrl.trim()) {
      setImportarUrlMsg({ tipo: "error", texto: "Pega la URL del producto" });
      return;
    }
    setImportandoUrl(true);
    setImportarUrlMsg(null);
    try {
      const resultado = await extraerProductoDeUrl(productoUrl.trim());
      if (!resultado.nombre && !resultado.precio) {
        setImportarUrlMsg({ tipo: "error", texto: "No se pudo extraer el nombre ni el precio de esa página — agrégalo manualmente." });
        return;
      }
      setForm((f) => ({
        ...f,
        name: resultado.nombre || f.name,
        price: resultado.precio != null ? String(resultado.precio) : f.price,
      }));
      setImagenPendienteUrl(resultado.imagenUrl || null);
      setImagenesCandidatas(resultado.imagenesCandidatas || []);
      setUrlReferenciaGuardada(resultado.urlReferencia || productoUrl.trim());
      setImportarUrlMsg({ tipo: "ok", texto: "Se llenó el nombre y el precio — revísalos antes de guardar." + (resultado.imagenUrl ? " También se encontró una imagen." : "") });
    } catch (err) {
      setImportarUrlMsg({ tipo: "error", texto: err.message || String(err) });
    } finally {
      setImportandoUrl(false);
    }
  };

  const handleBuscarPorNombre = async () => {
    if (!nombreBusqueda.trim()) {
      setImportarUrlMsg({ tipo: "error", texto: "Escribe el nombre del producto a buscar" });
      return;
    }
    setBuscandoPorNombre(true);
    setImportarUrlMsg(null);
    try {
      // 1. Intenta primero en supermercadosrd.com / catálogo de Bravo
      const resBravo = await buscarProductosSupermercadosRd(nombreBusqueda.trim());
      if (resBravo.length > 0 && resBravo[0].imagenUrl) {
        const mejor = resBravo[0];
        setForm((f) => ({
          ...f,
          name: mejor.nombre || f.name,
          category: mejor.categoria || f.category,
          price: mejor.precio != null && Number(mejor.precio) > 0 ? String(mejor.precio) : f.price,
          unit: mejor.unidad || f.unit,
        }));
        setImagenPendienteUrl(mejor.imagenUrl);
        setUrlReferenciaGuardada(mejor.fuente || "https://supermercadosrd.com/");
        setImportarUrlMsg({
          tipo: "ok",
          texto: `¡Encontrado! "${mejor.nombre}" con precio ${formatearPrecioRD(mejor.precio)} y foto oficial.`,
        });
        return;
      }

      // 2. Si no, fallback a buscarYExtraerProducto
      const resultado = await buscarYExtraerProducto(nombreBusqueda.trim());
      if (!resultado.nombre && !resultado.precio) {
        setImportarUrlMsg({ tipo: "error", texto: "No se encontró el producto automáticamente — agrégalo manualmente." });
        return;
      }
      setForm((f) => ({
        ...f,
        name: resultado.nombre || f.name,
        price: resultado.precio != null ? String(resultado.precio) : f.price,
      }));
      setImagenPendienteUrl(resultado.imagenUrl || null);
      setImagenesCandidatas(resultado.imagenesCandidatas || []);
      setUrlReferenciaGuardada(resultado.urlReferencia || null);
      setImportarUrlMsg({ tipo: "ok", texto: "Se encontró el producto y se llenó el nombre y el precio — revísalos antes de guardar." + (resultado.imagenUrl ? " También se encontró una imagen." : "") });
    } catch (err) {
      setImportarUrlMsg({ tipo: "error", texto: err.message || String(err) });
    } finally {
      setBuscandoPorNombre(false);
    }
  };

  const [formImage, setFormImage] = useState(null);
  const [formImagePreview, setFormImagePreview] = useState(null);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploadingId, setUploadingId] = useState(null);
  const [urlPickerId, setUrlPickerId] = useState(null);
  const [urlValue, setUrlValue] = useState("");
  const [urlError, setUrlError] = useState(null);
  const [configuringId, setConfiguringId] = useState(null);
  const [configForm, setConfigForm] = useState(null);
  const [configSaving, setConfigSaving] = useState(false);
  const [dismissedSugerencias, setDismissedSugerencias] = useState([]);
  const [agregadoId, setAgregadoId] = useState(null);
  const [editingPriceId, setEditingPriceId] = useState(null);
  const [showScanner, setShowScanner] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanMsg, setScanMsg] = useState(null);
  const [productosSeleccionados, setProductosSeleccionados] = useState(() => new Set());
  const [ordenSeleccionadaId, setOrdenSeleccionadaId] = useState("");
  const [agregandoSeleccionados, setAgregandoSeleccionados] = useState(false);
  const [creandoOrdenSeleccion, setCreandoOrdenSeleccion] = useState(false);
  const [errorSeleccion, setErrorSeleccion] = useState(null);
  const [showBravoCatalog, setShowBravoCatalog] = useState(false);
  const [bravoQuery, setBravoQuery] = useState("");
  const [bravoCategoria, setBravoCategoria] = useState("Todas");
  const [bravoPage, setBravoPage] = useState(1);
  const [bravoLoading, setBravoLoading] = useState(false);
  const [bravoError, setBravoError] = useState(null);
  const [bravoData, setBravoData] = useState({ total: 0, totalCatalogo: 0, categorias: ["Todas"], productos: [] });
  const [bravoImagenes, setBravoImagenes] = useState({});
  const [bravoImportandoId, setBravoImportandoId] = useState(null);
  const [bravoImportandoLote, setBravoImportandoLote] = useState(false);
  const [completandoFotos, setCompletandoFotos] = useState(false);
  const [bravoRefreshTick, setBravoRefreshTick] = useState(0);
  const [notifPermission, setNotifPermission] = useState(() =>
    typeof Notification !== "undefined" ? Notification.permission : "unsupported"
  );
  const formFileRef = useRef(null);
  const rowFileRefs = useRef({});

  const nombresExistentesSet = useMemo(() => {
    const s = new Set();
    (products || []).forEach((p) => {
      if (p?.name) s.add(normalizarTexto(p.name));
    });
    return s;
  }, [products]);

  const productosSinFoto = useMemo(() => (products || []).filter((p) => !p.imageUrl), [products]);

  useEffect(() => {
    if (!showBravoCatalog) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setBravoLoading(true);
      setBravoError(null);
      try {
        const res = await obtenerCatalogoBravo({
          q: bravoQuery,
          categoria: bravoCategoria,
          page: bravoPage,
          limit: 18,
          refresh: bravoRefreshTick > 0,
        });
        if (cancelled) return;
        setBravoData(res);
        const faltantes = (res.productos || [])
          .filter((item) => !item.imagenUrl && !bravoImagenes[item.nombre])
          .map((item) => item.nombre);
        if (faltantes.length > 0) {
          const mapa = await resolverImagenesProductos(faltantes);
          if (!cancelled && mapa) {
            setBravoImagenes((prev) => ({ ...prev, ...mapa }));
          }
        }
      } catch (err) {
        if (!cancelled) setBravoError(err?.message || "No se pudo cargar el catálogo de Bravo");
      } finally {
        if (!cancelled) setBravoLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showBravoCatalog, bravoQuery, bravoCategoria, bravoPage, bravoRefreshTick]);

  const handleToggleAutoBravoSync = async (checked) => {
    await saveBravoSyncConfig({
      autoSyncSemanal: Boolean(checked),
      frecuenciaDias: 7,
    }).catch(() => {});
  };

  const handleToggleCorreoBravo = async (checked) => {
    await saveBravoSyncConfig({
      notificarPorCorreo: Boolean(checked),
    }).catch(() => {});
  };

  const handleActivarNotifNavegador = async () => {
    if (typeof Notification === "undefined") return;
    try {
      const res = await Notification.requestPermission();
      setNotifPermission(res);
      if (res === "granted") {
        setScanMsg({ tipo: "ok", texto: "Alertas del navegador activadas para la actualización semanal de Bravo." });
      }
    } catch {}
  };

  const handleActualizarBravoAhora = async () => {
    if (!onSincronizarBravoAhora || bravoSyncBusy) return;
    try {
      const res = await onSincronizarBravoAhora();
      setBravoRefreshTick((t) => t + 1);
      if (res) {
        const cambios = res.actualizacionesUsuario?.length || 0;
        setScanMsg({
          tipo: "ok",
          texto:
            cambios > 0
              ? `Catálogo Bravo actualizado (${res.totalCatalogo} productos): se actualizaron ${cambios} precio(s) en tu catálogo y se envió notificación.`
              : `Catálogo Bravo verificado (${res.totalCatalogo} productos): tus precios coinciden al 100% y se generó la notificación.`,
        });
      }
    } catch (err) {
      setScanMsg({ tipo: "error", texto: err?.message || "No se pudo actualizar el catálogo de Bravo." });
    }
  };

  const importarProductoBravo = async (item) => {
    const clave = normalizarTexto(item.nombre);
    if (!clave || nombresExistentesSet.has(clave)) return false;
    const imgUrl = item.imagenUrl || bravoImagenes[item.nombre] || null;
    const category = CATEGORIES.includes(item.categoria) ? item.categoria : "Otros";
    const unit = UNITS.includes(item.unidad) ? item.unidad : "unidad";
    const docRef = await addProduct({
      name: item.nombre,
      category,
      unit,
      price: Number(item.precio) || 0,
      imageUrl: imgUrl,
      tienda: "Supermercados Bravo",
      urlReferencia: item.fuente || "https://superbravo.com.do/productosalcosto/",
    });
    if (imgUrl) {
      uploadProductImageFromUrl(docRef.id, imgUrl).catch(() => {});
    }
    return true;
  };

  const handleImportarUnoBravo = async (item) => {
    setBravoImportandoId(item.id);
    try {
      const ok = await importarProductoBravo(item);
      if (ok) {
        setScanMsg({ tipo: "ok", texto: `"${item.nombre}" agregado a tu catálogo con precio Bravo (${formatearPrecioRD(item.precio)}).` });
      }
    } catch (err) {
      setScanMsg({ tipo: "error", texto: err?.message || "No se pudo agregar el producto." });
    } finally {
      setBravoImportandoId(null);
    }
  };

  const bravoNuevosVisibles = useMemo(
    () => (bravoData.productos || []).filter((item) => !nombresExistentesSet.has(normalizarTexto(item.nombre))),
    [bravoData.productos, nombresExistentesSet]
  );

  const handleImportarVisiblesBravo = async () => {
    if (bravoNuevosVisibles.length === 0) return;
    setBravoImportandoLote(true);
    try {
      let agregados = 0;
      for (const item of bravoNuevosVisibles) {
        const ok = await importarProductoBravo(item);
        if (ok) agregados++;
      }
      setScanMsg({
        tipo: "ok",
        texto: `Se agregaron ${agregados} producto${agregados === 1 ? "" : "s"} con precios de Bravo y sin borrar ninguno de los tuyos.`,
      });
    } catch (err) {
      setScanMsg({ tipo: "error", texto: err?.message || "Error importando productos." });
    } finally {
      setBravoImportandoLote(false);
    }
  };

  const handleCompletarFotosFaltantes = async () => {
    if (productosSinFoto.length === 0) return;
    setCompletandoFotos(true);
    try {
      const lote = productosSinFoto.slice(0, 30);
      const mapa = await resolverImagenesProductos(lote.map((p) => p.name));
      let actualizadas = 0;
      for (const p of lote) {
        const img = mapa?.[p.name];
        if (img) {
          await setProductImageUrl(p.id, img);
          uploadProductImageFromUrl(p.id, img).catch(() => {});
          actualizadas++;
        }
      }
      setScanMsg({
        tipo: actualizadas > 0 ? "ok" : "info",
        texto:
          actualizadas > 0
            ? `Se asignaron imágenes a ${actualizadas} producto${actualizadas === 1 ? "" : "s"} de tu catálogo.`
            : "No se encontraron imágenes automáticas adicionales para los productos pendientes.",
      });
    } catch (err) {
      setScanMsg({ tipo: "error", texto: "No se pudieron completar las fotos automáticamente." });
    } finally {
      setCompletandoFotos(false);
    }
  };

  // Una orden "vigente" es cualquiera que aún no haya completado su ciclo
  // (no está Completada ni Cancelada) — puede estar en Borrador, ya enviada al
  // proveedor, o en compra presencial. Mientras siga vigente, los nuevos productos
  // se agregan ahí en vez de crear una orden nueva.
  const ordenVigente = useMemo(
    () => (ordenesCompra || []).find((o) => o.estado !== "Completada" && o.estado !== "Cancelada"),
    [ordenesCompra]
  );

  const ordenesAbiertas = useMemo(
    () => (ordenesCompra || []).filter((orden) => orden.estado !== "Completada" && orden.estado !== "Cancelada"),
    [ordenesCompra]
  );
  const productosMarcados = useMemo(
    () => products.filter((product) => productosSeleccionados.has(product.id)),
    [products, productosSeleccionados]
  );

  useEffect(() => {
    if (!ordenesAbiertas.some((orden) => orden.id === ordenSeleccionadaId)) {
      setOrdenSeleccionadaId(ordenesAbiertas[0]?.id || "");
    }
  }, [ordenesAbiertas, ordenSeleccionadaId]);

  useEffect(() => {
    if (!ordenesAbiertas.length) setProductosSeleccionados(new Set());
  }, [ordenesAbiertas.length]);

  const sugerencias = useMemo(() => {
    const productIds = new Set(products.map((p) => p.id));
    return calcularSugerenciasRecompra(historialCompras || [])
      .filter((s) => productIds.has(s.productId) && !dismissedSugerencias.includes(s.productId))
      .slice(0, 6);
  }, [historialCompras, products, dismissedSugerencias]);

  const agregarACompra = async (product) => {
    const ordenDestino = ordenesAbiertas.find((orden) => orden.id === ordenSeleccionadaId) || ordenVigente;
    await agregarItemABorrador(ordenDestino, { productId: product.id, productName: product.name, precioUnitario: product.price });
    setAgregadoId(product.id);
    setTimeout(() => setAgregadoId((prev) => (prev === product.id ? null : prev)), 1300);
  };

  const alternarSeleccionProducto = (productId) => {
    if (!ordenesAbiertas.length) return;
    setErrorSeleccion(null);
    setProductosSeleccionados((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(productId)) siguiente.delete(productId);
      else siguiente.add(productId);
      return siguiente;
    });
  };

  const agregarSeleccionAOrden = async () => {
    if (!productosMarcados.length || agregandoSeleccionados) return;
    if (!ordenesAbiertas.length) {
      setErrorSeleccion("Abre o crea una orden de compra antes de seleccionar productos.");
      return;
    }
    const ordenDestino = ordenesAbiertas.find((orden) => orden.id === ordenSeleccionadaId) || null;
    if (ordenesAbiertas.length > 0 && !ordenDestino) {
      setErrorSeleccion("Selecciona una orden abierta para continuar.");
      return;
    }
    setAgregandoSeleccionados(true);
    setErrorSeleccion(null);
    try {
      const items = productosMarcados.map((product) => ({
        productId: product.id,
        productName: product.name,
        cantidad: 1,
        precioUnitario: product.price ?? null,
      }));
      await agregarItemsABorrador(ordenDestino, items);
      setProductosSeleccionados(new Set());
      if (onNavigate) onNavigate("ordenes-compra");
    } catch (err) {
      setErrorSeleccion(err.message || "No se pudieron agregar los productos a la orden.");
    } finally {
      setAgregandoSeleccionados(false);
    }
  };

  const crearOrdenParaSeleccion = async () => {
    if (ordenesAbiertas.length || creandoOrdenSeleccion) return;
    setCreandoOrdenSeleccion(true);
    setErrorSeleccion(null);
    try {
      const orden = await addOrdenCompra({ items: [] });
      setScanMsg({ tipo: "ok", texto: `Se creó la orden ${orden.folio}. Ya puedes seleccionar productos del catálogo.` });
    } catch (err) {
      setErrorSeleccion(err.message || "No se pudo crear la orden de compra.");
    } finally {
      setCreandoOrdenSeleccion(false);
    }
  };

  const agregarSugerenciaACompra = async (sugerencia) => {
    const product = products.find((p) => p.id === sugerencia.productId);
    await agregarItemABorrador(ordenVigente, {
      productId: sugerencia.productId,
      productName: sugerencia.productName,
      precioUnitario: product?.price ?? null,
    });
    setDismissedSugerencias((prev) => [...prev, sugerencia.productId]);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    );
  }, [products, search]);

  const handleBarcodeDetected = async (codigo) => {
    setShowScanner(false);
    setScanBusy(true);
    setScanMsg(null);
    try {
      const yaExiste = products.find((p) => p.codigoBarras === codigo);
      if (yaExiste) {
        await agregarACompra(yaExiste);
        setScanMsg({ tipo: "ok", texto: `"${yaExiste.name}" ya estaba en tu catálogo — lo agregué a tu orden de compra.` });
        return;
      }
      const resultado = await buscarProductoPorCodigo(codigo);
      setShowForm(true);
      if (resultado?.nombre) {
        setForm((f) => ({ ...f, name: resultado.nombre, codigoBarras: codigo }));
        if (resultado.imagen) setImagenPendienteUrl(resultado.imagen);
        setScanMsg({ tipo: "ok", texto: `Encontrado: ${resultado.nombre}. Revisa el nombre y completa el precio.` });
      } else {
        setForm((f) => ({ ...f, name: "", codigoBarras: codigo }));
        setScanMsg({ tipo: "info", texto: `No encontré este código (${codigo}) en la base de datos. Completa el nombre a mano.` });
      }
    } finally {
      setScanBusy(false);
    }
  };

  const handleFormImagePick = (file) => {
    if (!file) return;
    setFormImage(file);
    setFormImagePreview(URL.createObjectURL(file));
  };

  const handleAdd = async () => {
    const name = form.name.trim();
    if (!name) return;
    setSaving(true);
    setFormError(null);
    try {
      const price = parseFloat(form.price);
      const docRef = await addProduct({
        name,
        category: form.category,
        unit: form.unit,
        price: Number.isFinite(price) ? price : 0,
        codigoBarras: form.codigoBarras || null,
        urlReferencia: urlReferenciaGuardada || null,
      });
      if (formImage) {
        await uploadProductImage(docRef.id, formImage);
      } else if (imagenPendienteUrl) {
        await uploadProductImageFromUrl(docRef.id, imagenPendienteUrl).catch(() =>
          setProductImageUrl(docRef.id, imagenPendienteUrl).catch(() => {})
        );
      }
      setForm({ name: "", category: CATEGORIES[0], unit: UNITS[0], price: "", codigoBarras: "" });
      setFormImage(null);
      setFormImagePreview(null);
      setProductoUrl("");
      setImagenPendienteUrl(null);
      setImagenesCandidatas([]);
      setUrlReferenciaGuardada(null);
      setImportarUrlMsg(null);
      setShowForm(false);
    } catch (err) {
      setFormError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRowImagePick = async (id, file) => {
    if (!file) return;
    setUploadingId(id);
    setUrlError(null);
    try {
      await uploadProductImage(id, file);
    } catch (err) {
      setUrlPickerId(id);
      setUrlError(err?.message || "No se pudo subir la imagen.");
    } finally {
      setUploadingId(null);
    }
  };

  const handleGuardarImagenPorUrl = async (id) => {
    if (!urlValue.trim()) {
      setUrlError("Pega una URL de imagen");
      return;
    }
    setUploadingId(id);
    setUrlError(null);
    try {
      await uploadProductImageFromUrl(id, urlValue.trim());
      setUrlPickerId(null);
      setUrlValue("");
    } catch (err) {
      setUrlError(err.message || String(err));
    } finally {
      setUploadingId(null);
    }
  };

  const handlePriceBlur = (id, value) => {
    const price = parseFloat(value);
    if (Number.isFinite(price)) updateProductPrice(id, price);
  };

  const handleAddToList = (id) => {
    const product = products.find((p) => p.id === id);
    if (product) agregarACompra(product);
  };

  const openConfig = (p) => {
    const unidadesActuales = unidadesRestantesProducto(p);
    const baseUnidades = unidadesActuales != null
      ? String(unidadesActuales)
      : (p.unidadesDisponibles != null
          ? String(p.unidadesDisponibles)
          : (p.unidadesPorPaquete != null ? String(p.unidadesPorPaquete) : "30"));

    setConfiguringId(p.id);
    setConfigForm({
      seguimiento: !!p.seguimiento,
      unidadesPorPaquete: p.unidadesPorPaquete != null ? String(p.unidadesPorPaquete) : "30",
      consumoDiario: p.consumoDiario != null ? String(p.consumoDiario) : "1",
      diasAviso: p.diasAviso != null ? String(p.diasAviso) : "5",
      unidadesAjustadas: baseUnidades,
      fechaInicioAjuste: todayStr(),
      ajusteTocado: !p.seguimiento || !p.fechaInicio,
      entidadId: p.entidadId || "",
      pedidoAutomatico: !!p.pedidoAutomatico,
      cantidadPedidoAuto: p.cantidadPedidoAuto != null ? String(p.cantidadPedidoAuto) : "1",
      notasPedidoAuto: p.notasPedidoAuto || "",
      direccionPedidoAuto: p.direccionPedidoAuto || "",
    });
  };

  const closeConfig = () => {
    setConfiguringId(null);
    setConfigForm(null);
    if (onClearFocus) onClearFocus();
  };

  const asociarFarmaciaLosHidalgos = async () => {
    let hidalgos = (entidades || []).find(
      (e) => /los\s+hidalgos/i.test(e.name) || (e.type === "Farmacia" && /hidalgos/i.test(e.name))
    );
    if (!hidalgos) {
      const docRef = await addEntidad(FARMACIA_LOS_HIDALGOS);
      setConfigForm((prev) => ({ ...prev, entidadId: docRef.id }));
    } else {
      setConfigForm((prev) => ({ ...prev, entidadId: hidalgos.docId }));
    }
  };

  const pedirAFarmaciaDirecto = async (producto, entidad, cantidad = 1) => {
    const entidadFinal = entidad?.phone ? entidad : {
      ...FARMACIA_LOS_HIDALGOS,
      docId: entidad?.docId || null,
      name: entidad?.name || FARMACIA_LOS_HIDALGOS.name,
      phone: entidad?.phone || FARMACIA_LOS_HIDALGOS.phone,
    };
    const cant = cantidad || configForm?.cantidadPedidoAuto || producto.cantidadPedidoAuto || 1;
    const msg = construirMensajePedidoFarmacia(producto, entidadFinal, {
      cantidad: cant,
      direccion: configForm?.direccionPedidoAuto || producto.direccionPedidoAuto || "",
      notas: configForm?.notasPedidoAuto || producto.notasPedidoAuto || "",
    });

    try {
      await registrarPedidoFarmacia({
        productId: producto.id,
        productName: producto.name,
        entidadId: entidadFinal.docId,
        entidadName: entidadFinal.name,
        telefono: entidadFinal.phone,
        cantidad: cant,
        notas: configForm?.notasPedidoAuto || producto.notasPedidoAuto || "",
        direccion: configForm?.direccionPedidoAuto || producto.direccionPedidoAuto || "",
        automatico: false,
      });
    } catch (e) {
      console.error("No se pudo registrar pedido manual:", e);
    }

    const url = formatWhatsappUrl(entidadFinal.phone, msg);
    window.open(url, "_blank");
  };

  const saveConfig = async () => {
    const producto = products.find((p) => p.id === configuringId);
    if (!producto) return;
    setConfigSaving(true);
    try {
      const unidadesPorPaquete = Math.max(1, parseFloat(configForm.unidadesPorPaquete) || 1);
      const consumoDiario = Math.max(0.25, parseFloat(configForm.consumoDiario) || 1);
      const diasAviso = Math.max(1, parseInt(configForm.diasAviso, 10) || 5);
      const cantidadPedidoAuto = Math.max(1, parseFloat(configForm.cantidadPedidoAuto) || 1);

      const fields = {
        seguimiento: configForm.seguimiento,
        unidadesPorPaquete,
        consumoDiario,
        diasAviso,
        entidadId: configForm.entidadId || null,
        entidadName: entidades.find((e) => e.docId === configForm.entidadId)?.name || "",
        pedidoAutomatico: !!configForm.pedidoAutomatico,
        cantidadPedidoAuto,
        notasPedidoAuto: configForm.notasPedidoAuto || "",
        direccionPedidoAuto: configForm.direccionPedidoAuto || "",
      };

      const consumoCambio = Number(producto.consumoDiario || 1) !== consumoDiario;
      if (configForm.seguimiento && (configForm.ajusteTocado || consumoCambio || !producto.fechaInicio)) {
        const unidadesNum = Math.max(0, parseFloat(configForm.unidadesAjustadas) || 0);
        const fechaAjuste = configForm.fechaInicioAjuste || todayStr();
        Object.assign(
          fields,
          ajustarInventarioProducto(unidadesNum, {
            fechaInicio: fechaAjuste,
            unidadesPorPaquete,
            consumoDiario,
          })
        );

        const previewProd = { ...producto, ...fields };
        const diasDespues = diasRestantesProducto(previewProd);
        const unidadesDespues = unidadesRestantesProducto(previewProd);
        if (
          producto.ultimoPedidoAutomatico &&
          diasDespues != null &&
          diasDespues > diasAviso &&
          unidadesDespues != null &&
          unidadesDespues > 5
        ) {
          fields.ultimoPedidoAutomatico = null;
        }
      }

      await updateProducto(configuringId, fields);
      closeConfig();
    } finally {
      setConfigSaving(false);
    }
  };

  return (
    <div>
      <ComprasProrateadas compras={comprasProrateadas} categoriasGasto={categoriasGasto} products={products} />

      {ordenVigente && (ordenVigente.items || []).length > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            background: "var(--sage-bg)",
            border: "1px solid var(--sage)",
            borderRadius: 10,
            padding: "9px 12px",
            marginBottom: 16,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: 12.5, color: "var(--sage)" }}>
            Tienes {ordenVigente.items.length} producto(s) en tu orden de compra {ordenVigente.folio} ({ordenVigente.estado}).
          </span>
          {onNavigate && (
            <button
              onClick={() => onNavigate("ordenes-compra")}
              style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 12px", fontSize: 11.5, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 7, cursor: "pointer", flexShrink: 0 }}
            >
              <ShoppingCart size={12} /> Ver orden de compra
            </button>
          )}
        </div>
      )}

      {ordenesAbiertas.length === 0 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "11px 13px", marginBottom: 14, border: "1px solid var(--line)", borderRadius: 10, background: "var(--card)", flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 180 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 3 }}>Sin orden de compra abierta</div>
            <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>Crea una orden de compra o toca + Agregar en cualquier producto para iniciar tu lista.</div>
            {errorSeleccion && <div role="alert" style={{ marginTop: 5, fontSize: 11.5, color: "var(--stamp)" }}>{errorSeleccion}</div>}
          </div>
          <button
            type="button"
            onClick={crearOrdenParaSeleccion}
            disabled={creandoOrdenSeleccion}
            style={{ display: "flex", alignItems: "center", gap: 7, padding: "8px 12px", border: "none", borderRadius: 8, background: "var(--sage)", color: "#fff", fontSize: 12, fontWeight: 600, cursor: creandoOrdenSeleccion ? "wait" : "pointer", whiteSpace: "nowrap" }}
          >
            <ShoppingCart size={14} /> {creandoOrdenSeleccion ? "Creando…" : "Crear orden de compra"}
          </button>
        </div>
      )}

      {productosMarcados.length > 0 && (
        <div className="despensa-catalogo-seleccion-barra">
          <div style={{ minWidth: 0, flex: "1 1 200px" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
              {productosMarcados.length} producto{productosMarcados.length === 1 ? "" : "s"} elegido{productosMarcados.length === 1 ? "" : "s"}
            </div>
            <div className="despensa-mono" style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 3 }}>
              Total estimado: ${productosMarcados.reduce((total, product) => total + (Number(product.price) || 0), 0).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="despensa-scroll-x" style={{ display: "flex", gap: 5, marginTop: 6, overflowX: "auto", paddingBottom: 2 }}>
              {productosMarcados.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => alternarSeleccionProducto(item.id)}
                  title={`Quitar ${item.name}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "3px 7px",
                    borderRadius: 6,
                    border: "1px solid var(--line)",
                    background: "var(--card)",
                    color: "var(--ink)",
                    fontSize: 11,
                    whiteSpace: "nowrap",
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <span style={{ maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis" }}>{item.name}</span>
                  <X size={11} style={{ color: "var(--ink-soft)" }} />
                </button>
              ))}
            </div>
          </div>
          {ordenesAbiertas.length > 1 && (
            <select
              aria-label="Orden de compra abierta"
              value={ordenSeleccionadaId}
              onChange={(event) => setOrdenSeleccionadaId(event.target.value)}
              style={{ minWidth: 150, maxWidth: 210, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, background: "var(--card)", color: "var(--ink)", fontSize: 12 }}
            >
              {ordenesAbiertas.map((orden) => (
                <option key={orden.id} value={orden.id}>
                  {orden.folio} · {orden.estado}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={agregarSeleccionAOrden}
            disabled={agregandoSeleccionados}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "9px 13px", border: "none", borderRadius: 9, background: "var(--sage)", color: "#fff", fontWeight: 600, fontSize: 12, cursor: agregandoSeleccionados ? "wait" : "pointer", whiteSpace: "nowrap" }}
          >
            <ShoppingCart size={14} />
            {agregandoSeleccionados
              ? "Agregando…"
              : `Agregar a ${ordenesAbiertas.find((orden) => orden.id === ordenSeleccionadaId)?.folio || "la orden"}`}
          </button>
          <button
            type="button"
            onClick={() => { setProductosSeleccionados(new Set()); setErrorSeleccion(null); }}
            aria-label="Limpiar selección"
            title="Limpiar selección"
            style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 32, height: 32, flexShrink: 0, border: "1px solid var(--line)", borderRadius: 8, background: "var(--card)", color: "var(--ink-soft)", cursor: "pointer" }}
          >
            <X size={15} />
          </button>
          {errorSeleccion && <div role="alert" style={{ flexBasis: "100%", fontSize: 11.5, color: "var(--stamp)" }}>{errorSeleccion}</div>}
        </div>
      )}

      {onNavigate && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10, marginBottom: 16 }}>
          <button
            onClick={() => onNavigate("escanear-factura")}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              width: "100%",
              padding: "11px 14px",
              fontSize: 13,
              fontWeight: 500,
              background: "var(--ink)",
              color: "var(--paper)",
              border: "none",
              borderRadius: 10,
              cursor: "pointer",
            }}
          >
            <Camera size={15} /> Registrar compra (escanear factura)
          </button>
          <button
            onClick={() => onNavigate("recetas")}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              width: "100%",
              padding: "11px 14px",
              fontSize: 13,
              fontWeight: 600,
              background: "var(--sage-bg)",
              color: "var(--sage)",
              border: "1px solid var(--sage)",
              borderRadius: 10,
              cursor: "pointer",
            }}
          >
            <UtensilsCrossed size={15} /> Sugerir platos con mi despensa (IA)
          </button>
        </div>
      )}

      {sugerencias.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
            <Sparkles size={13} style={{ color: "var(--sage)" }} />
            <span className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
              Sugerencias basadas en tus hábitos de compra
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {sugerencias.map((s) => (
              <div
                key={s.productId}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  background: s.vencido ? "var(--stamp-bg)" : "var(--sage-bg)",
                  border: `1px solid ${s.vencido ? "var(--stamp)" : "var(--sage)"}`,
                  borderRadius: 10,
                  padding: "9px 12px",
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 500 }}>{s.productName}</div>
                  <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                    Sueles comprarlo cada ~{s.promedioDias} días · última vez hace {s.diasDesdeUltima} días
                    {s.vencido && " · ya deberías haberlo repuesto"}
                  </div>
                </div>
                <button
                  onClick={() => agregarSugerenciaACompra(s)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "6px 10px",
                    fontSize: 11.5,
                    fontWeight: 500,
                    background: s.vencido ? "var(--stamp)" : "var(--sage)",
                    color: "#fff",
                    border: "none",
                    borderRadius: 7,
                    cursor: "pointer",
                    flexShrink: 0,
                    whiteSpace: "nowrap",
                  }}
                >
                  <ShoppingCart size={12} /> Agregar a compra
                </button>
                <button
                  onClick={() => setDismissedSugerencias((prev) => [...prev, s.productId])}
                  title="Descartar"
                  style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, background: "transparent", color: "var(--ink-soft)", border: "none", cursor: "pointer", flexShrink: 0 }}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 200px" }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: 11, color: "var(--ink-soft)" }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar producto o categoría"
            style={{
              width: "100%",
              padding: "8px 10px 8px 30px",
              border: "1px solid var(--line)",
              borderRadius: 8,
              background: "var(--card)",
              fontSize: 13,
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => setShowBravoCatalog((s) => !s)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            fontSize: 13,
            fontWeight: 600,
            background: showBravoCatalog ? "var(--sage)" : "var(--sage-bg)",
            color: showBravoCatalog ? "#fff" : "var(--sage)",
            border: "1px solid var(--sage)",
            borderRadius: 8,
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          <Store size={14} /> {showBravoCatalog ? "Ocultar Bravo" : "Catálogo Bravo"}
        </button>
        {productosSinFoto.length > 0 && (
          <button
            type="button"
            onClick={handleCompletarFotosFaltantes}
            disabled={completandoFotos}
            title="Buscar fotos reales para tus productos que aún no tienen imagen"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 12px",
              fontSize: 12.5,
              fontWeight: 500,
              background: "var(--card)",
              color: "var(--ink)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              cursor: completandoFotos ? "wait" : "pointer",
              flexShrink: 0,
            }}
          >
            <Sparkles size={14} style={{ color: "var(--amber)" }} />
            {completandoFotos ? "Buscando fotos…" : `Completar fotos (${productosSinFoto.length})`}
          </button>
        )}
        <button
          onClick={() => {
            setScanMsg(null);
            setShowScanner(true);
          }}
          title="Escanear código de barras"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            fontSize: 13,
            fontWeight: 500,
            background: "var(--sage)",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          <ScanLine size={14} /> Escanear
        </button>
        <button
          onClick={() => setShowForm((s) => !s)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            fontSize: 13,
            fontWeight: 500,
            background: "var(--ink)",
            color: "var(--paper)",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          {showForm ? <X size={14} /> : <Plus size={14} />}
          {showForm ? "Cancelar" : "Agregar producto"}
        </button>

      </div>

      {showBravoCatalog && (
        <div
          style={{
            background: "var(--card)",
            border: "1px solid var(--sage)",
            borderRadius: 12,
            padding: 14,
            marginBottom: 18,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                <Store size={16} style={{ color: "var(--sage)" }} />
                <span className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 700 }}>
                  Catálogo Supermercados Bravo
                </span>
                <span
                  className="despensa-mono"
                  style={{ fontSize: 10.5, fontWeight: 600, padding: "2px 8px", borderRadius: 20, background: "var(--sage-bg)", color: "var(--sage)" }}
                >
                  Precios reales RD$ · {bravoData.totalCatalogo || 0} productos
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 3 }}>
                Agrega los productos que quieras a tu catálogo con precio de Bravo e imagen automática — los productos que ya tienes no se modifican ni se eliminan.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowBravoCatalog(false)}
              aria-label="Cerrar catálogo Bravo"
              style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 4 }}
            >
              <X size={18} />
            </button>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
              padding: "9px 11px",
              marginBottom: 10,
              borderRadius: 9,
              background: "var(--paper)",
              border: "1px solid var(--line)",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 250px" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <Clock size={13} style={{ color: "var(--sage)" }} />
                <span>
                  {bravoSyncConfig?.ultimaActualizacionMs
                    ? `Última revisión: ${new Date(bravoSyncConfig.ultimaActualizacionMs).toLocaleDateString("es-DO", { day: "2-digit", month: "2-digit", year: "numeric" })}`
                    : "Revisión semanal lista para ejecutarse"}
                </span>
                {bravoSyncConfig?.proximaActualizacionMs && (
                  <span style={{ fontSize: 11, fontWeight: 500, color: "var(--ink-soft)" }}>
                    · Próxima semanal: {new Date(bravoSyncConfig.proximaActualizacionMs).toLocaleDateString("es-DO", { day: "2-digit", month: "2-digit", year: "numeric" })}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", fontSize: 11.5, color: "var(--ink-soft)" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={bravoSyncConfig?.autoSyncSemanal !== false}
                    onChange={(e) => handleToggleAutoBravoSync(e.target.checked)}
                    style={{ accentColor: "var(--sage)" }}
                  />
                  Actualizar cada semana
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={bravoSyncConfig?.notificarPorCorreo !== false}
                    onChange={(e) => handleToggleCorreoBravo(e.target.checked)}
                    style={{ accentColor: "var(--sage)" }}
                  />
                  Avisar por correo ({notifEmailConfig?.email || userEmail || "configurado"})
                </label>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
              {notifPermission === "default" && (
                <button
                  type="button"
                  onClick={handleActivarNotifNavegador}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "6px 10px",
                    borderRadius: 7,
                    border: "1px solid var(--line)",
                    background: "var(--card)",
                    color: "var(--ink)",
                    fontSize: 11.5,
                    fontWeight: 500,
                    cursor: "pointer",
                  }}
                >
                  <Bell size={13} style={{ color: "var(--amber)" }} /> Activar alertas
                </button>
              )}
              {notifPermission === "granted" && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: "var(--sage)", fontWeight: 600 }}>
                  <Bell size={12} /> Alertas activas
                </span>
              )}
              <button
                type="button"
                onClick={handleActualizarBravoAhora}
                disabled={bravoSyncBusy}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  borderRadius: 7,
                  border: "1px solid var(--sage)",
                  background: "var(--sage-bg)",
                  color: "var(--sage)",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: bravoSyncBusy ? "wait" : "pointer",
                }}
              >
                <RefreshCw size={13} />
                {bravoSyncBusy ? "Actualizando…" : "Actualizar precios ahora"}
              </button>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <div style={{ position: "relative", flex: "1 1 200px" }}>
              <Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--ink-soft)" }} />
              <input
                value={bravoQuery}
                onChange={(e) => {
                  setBravoQuery(e.target.value);
                  setBravoPage(1);
                }}
                placeholder="Buscar en Bravo (ej. arroz, pollo, aceite, leche…)"
                style={{
                  width: "100%",
                  padding: "7px 10px 7px 30px",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  background: "var(--paper)",
                  color: "var(--ink)",
                  fontSize: 12.5,
                  boxSizing: "border-box",
                }}
              />
            </div>
            <select
              value={bravoCategoria}
              onChange={(e) => {
                setBravoCategoria(e.target.value);
                setBravoPage(1);
              }}
              style={{
                padding: "7px 10px",
                border: "1px solid var(--line)",
                borderRadius: 8,
                background: "var(--paper)",
                color: "var(--ink)",
                fontSize: 12.5,
              }}
            >
              {(bravoData.categorias || ["Todas"]).map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            {bravoNuevosVisibles.length > 0 && (
              <button
                type="button"
                onClick={handleImportarVisiblesBravo}
                disabled={bravoImportandoLote}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "7px 12px",
                  border: "none",
                  borderRadius: 8,
                  background: "var(--sage)",
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: bravoImportandoLote ? "wait" : "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                <Plus size={14} />
                {bravoImportandoLote ? "Importando…" : `Agregar visibles (${bravoNuevosVisibles.length})`}
              </button>
            )}
          </div>

          {bravoError ? (
            <div style={{ fontSize: 12.5, color: "var(--stamp)", padding: "12px 0" }}>{bravoError}</div>
          ) : bravoLoading && (bravoData.productos || []).length === 0 ? (
            <div style={{ fontSize: 12.5, color: "var(--ink-soft)", padding: "18px 0", textAlign: "center" }}>
              Cargando productos y precios oficiales de Supermercados Bravo…
            </div>
          ) : (bravoData.productos || []).length === 0 ? (
            <div style={{ fontSize: 12.5, color: "var(--ink-soft)", padding: "18px 0", textAlign: "center" }}>
              No se encontraron productos en Bravo con ese filtro.
            </div>
          ) : (
            <>
              <div className="despensa-catalogo-grid" style={{ opacity: bravoLoading ? 0.65 : 1 }}>
                {bravoData.productos.map((item) => {
                  const yaExiste = nombresExistentesSet.has(normalizarTexto(item.nombre));
                  const imgSrc = item.imagenUrl || bravoImagenes[item.nombre] || null;
                  return (
                    <div key={item.id} className="despensa-catalogo-card" style={{ background: "var(--paper)" }}>
                      <div
                        style={{
                          width: "100%",
                          aspectRatio: "1 / 1",
                          borderBottom: "1px solid var(--line-soft)",
                          backgroundColor: imgSrc ? "#ffffff" : "var(--card)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          overflow: "hidden",
                        }}
                      >
                        {imgSrc ? (
                          <ProductoImagen
                            src={imgSrc}
                            alt={item.nombre}
                            fit="contain"
                            fallback={
                              <span style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--card)", color: "var(--ink-soft)" }}>
                                <ImageIcon size={24} />
                              </span>
                            }
                          />
                        ) : (
                          <ImageIcon size={24} style={{ color: "var(--ink-soft)", opacity: 0.6 }} />
                        )}
                      </div>
                      <div style={{ padding: "8px 10px 10px", display: "flex", flexDirection: "column", flex: 1 }}>
                        <div
                          style={{
                            fontSize: 12.5,
                            fontWeight: 600,
                            lineHeight: 1.25,
                            minHeight: 31,
                            display: "-webkit-box",
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: "vertical",
                            overflow: "hidden",
                          }}
                        >
                          {item.nombre}
                        </div>
                        <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 2, marginBottom: 6 }}>
                          {item.categoria} · por {item.unidad}
                        </div>
                        <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--sage)", marginTop: "auto", marginBottom: 8 }}>
                          {formatearPrecioRD(item.precio)}
                        </div>
                        {yaExiste ? (
                          <div
                            style={{
                              height: 30,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 4,
                              borderRadius: 7,
                              background: "var(--sage-bg)",
                              color: "var(--sage)",
                              fontSize: 11.5,
                              fontWeight: 600,
                            }}
                          >
                            <Check size={13} /> En tu catálogo
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleImportarUnoBravo(item)}
                            disabled={bravoImportandoId === item.id}
                            className="despensa-catalogo-btn-add"
                            style={{ width: "100%" }}
                          >
                            <Plus size={13} />
                            <span>{bravoImportandoId === item.id ? "Agregando…" : "Agregar"}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {bravoData.total > 18 && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12, gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                    Mostrando {(bravoPage - 1) * 18 + 1}–{Math.min(bravoPage * 18, bravoData.total)} de {bravoData.total}
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <button
                      type="button"
                      disabled={bravoPage <= 1}
                      onClick={() => setBravoPage((p) => Math.max(1, p - 1))}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "5px 10px",
                        borderRadius: 7,
                        border: "1px solid var(--line)",
                        background: "var(--paper)",
                        color: "var(--ink)",
                        fontSize: 12,
                        cursor: bravoPage <= 1 ? "not-allowed" : "pointer",
                        opacity: bravoPage <= 1 ? 0.5 : 1,
                      }}
                    >
                      <ChevronLeft size={14} /> Anterior
                    </button>
                    <span className="despensa-mono" style={{ fontSize: 12 }}>
                      {bravoPage} / {Math.max(1, Math.ceil(bravoData.total / 18))}
                    </span>
                    <button
                      type="button"
                      disabled={bravoPage * 18 >= bravoData.total}
                      onClick={() => setBravoPage((p) => p + 1)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "5px 10px",
                        borderRadius: 7,
                        border: "1px solid var(--line)",
                        background: "var(--paper)",
                        color: "var(--ink)",
                        fontSize: 12,
                        cursor: bravoPage * 18 >= bravoData.total ? "not-allowed" : "pointer",
                        opacity: bravoPage * 18 >= bravoData.total ? 0.5 : 1,
                      }}
                    >
                      Siguiente <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {scanBusy && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12 }}>
          Buscando el producto…
        </div>
      )}
      {scanMsg && (
        <div
          style={{
            fontSize: 12.5,
            marginBottom: 12,
            padding: "9px 12px",
            borderRadius: 8,
            background: scanMsg.tipo === "ok" ? "var(--sage-bg)" : "var(--amber-bg)",
            color: scanMsg.tipo === "ok" ? "var(--sage)" : "var(--amber)",
          }}
        >
          {scanMsg.texto}
        </div>
      )}

      {showScanner && (
        <BarcodeScanner onDetected={handleBarcodeDetected} onClose={() => setShowScanner(false)} />
      )}

      {showForm && (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
          <div style={{ marginBottom: 12, paddingBottom: 12, borderBottom: "1px solid var(--line-soft)" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>
              Buscar producto por nombre (lo encuentra en supermercadosrd.com automáticamente, sin que pegues ninguna URL)
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                placeholder='Ej. "jabón de avena protex"'
                value={nombreBusqueda}
                onChange={(e) => setNombreBusqueda(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleBuscarPorNombre()}
                style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
              <button
                type="button"
                onClick={handleBuscarPorNombre}
                disabled={buscandoPorNombre}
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
                  cursor: buscandoPorNombre ? "wait" : "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                <Search size={13} /> {buscandoPorNombre ? "Buscando…" : "Buscar"}
              </button>
            </div>
          </div>

          <div style={{ marginBottom: 12, paddingBottom: 12, borderBottom: "1px solid var(--line-soft)" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>
              Importar desde una página de producto (opcional — puede que no funcione en todos los sitios)
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                placeholder="Pega la URL del producto"
                value={productoUrl}
                onChange={(e) => setProductoUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleImportarDesdeUrl()}
                style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
              <button
                type="button"
                onClick={handleImportarDesdeUrl}
                disabled={importandoUrl}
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
                  cursor: importandoUrl ? "not-allowed" : "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                <LinkIcon size={13} /> {importandoUrl ? "Buscando…" : "Importar"}
              </button>
            </div>
            {importarUrlMsg && (
              <div style={{ marginTop: 8, fontSize: 11.5, color: importarUrlMsg.tipo === "ok" ? "var(--sage)" : "var(--stamp)" }}>
                {importarUrlMsg.texto}
              </div>
            )}
            {imagenesCandidatas.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>Elige la foto del producto:</div>
                <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
                  {imagenesCandidatas.map((img) => (
                    <button
                      key={img}
                      onClick={() => setImagenPendienteUrl(img)}
                      style={{
                        flexShrink: 0,
                        width: 56,
                        height: 56,
                        padding: 0,
                        borderRadius: 8,
                        border: img === imagenPendienteUrl ? "2px solid var(--sage)" : "1px solid var(--line)",
                        overflow: "hidden",
                        cursor: "pointer",
                        background: "var(--card)",
                      }}
                    >
                      <ProductoImagen
                        src={img}
                        alt=""
                        fit="cover"
                        fallback={
                          <span style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--ink-soft)" }}>
                            <ImageIcon size={18} />
                          </span>
                        }
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div style={{ display: "flex", gap: 10, marginBottom: 10 }}>
            <input
              ref={formFileRef}
              type="file"
              accept="image/*,.webp,.avif,.png,.jpg,.jpeg"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                handleFormImagePick(file);
              }}
              style={{ display: "none" }}
            />
            <button
              type="button"
              onClick={() => formFileRef.current?.click()}
              title="Agregar foto"
              style={{
                width: 56,
                height: 56,
                flexShrink: 0,
                borderRadius: 8,
                border: "1px dashed var(--line)",
                backgroundColor: (formImagePreview || imagenPendienteUrl) ? "#ffffff" : "var(--card)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--ink-soft)",
                cursor: "pointer",
                padding: 0,
                overflow: "hidden",
              }}
            >
              {(formImagePreview || imagenPendienteUrl) ? (
                <ProductoImagen
                  src={formImagePreview || imagenPendienteUrl}
                  alt={form.name || "Vista previa"}
                  fit="contain"
                  fallback={<Camera size={18} />}
                />
              ) : (
                <Camera size={18} />
              )}
            </button>
            <div
              className="despensa-formgrid"
              style={{ flex: 1, display: "grid", gridTemplateColumns: "2fr 1.3fr 1fr 1fr", gap: 8 }}
            >
              <input
                autoFocus
                placeholder="Nombre del producto"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && handleAdd()}
                style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="Precio"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && handleAdd()}
                style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />

            </div>
          </div>
          <button
            onClick={handleAdd}
            disabled={!form.name.trim() || saving}
            style={{
              padding: "7px 16px",
              fontSize: 13,
              fontWeight: 500,
              background: form.name.trim() ? "var(--sage)" : "var(--line)",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: form.name.trim() && !saving ? "pointer" : "not-allowed",
            }}
          >
            {saving ? "Guardando…" : "Guardar producto"}
          </button>
          {formError && (
            <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>
              No se pudo guardar: {formError}
            </div>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          {products.length === 0
            ? "Tu catálogo está vacío. Agrega tu primer producto."
            : "No hay productos que coincidan con la búsqueda."}
        </div>
      ) : (
        <div className="despensa-catalogo-grid">
          {filtered.map((p) => {
            const precioNum = Number(p.price) || 0;
            const precioTexto = `$${precioNum.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
            const editandoPrecio = editingPriceId === p.id;
            return (
            <div
              key={p.id}
              id={`producto-card-${p.id}`}
              data-record-id={p.id}
              className={`despensa-catalogo-card${configuringId === p.id ? " despensa-catalogo-card--configuring" : ""}`}
              onClick={(event) => {
                if (!ordenesAbiertas.length || urlPickerId === p.id || event.target.closest("button, input, select, textarea, a")) return;
                alternarSeleccionProducto(p.id);
              }}
              aria-disabled={!ordenesAbiertas.length}
              title={ordenesAbiertas.length ? "Haz clic para elegir este producto para una orden" : "Usa + Agregar o crea una orden de compra"}
              style={{
                cursor: ordenesAbiertas.length ? "pointer" : "default",
              }}
            >
              <div style={{ position: "relative" }}>
                <input
                  ref={(el) => (rowFileRefs.current[p.id] = el)}
                  type="file"
                  accept="image/*,.webp,.avif,.png,.jpg,.jpeg"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    handleRowImagePick(p.id, file);
                  }}
                  style={{ display: "none" }}
                />
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (p.imageUrl && ordenesAbiertas.length) alternarSeleccionProducto(p.id);
                    else if (!p.imageUrl) rowFileRefs.current[p.id]?.click();
                  }}
                  title={p.imageUrl ? (ordenesAbiertas.length ? "Elegir para orden de compra" : "Foto del producto") : "Agregar foto"}
                  style={{
                    width: "100%",
                    aspectRatio: "1 / 1",
                    border: "none",
                    borderBottom: "1px solid var(--line-soft)",
                    backgroundColor: p.imageUrl ? "#ffffff" : "var(--paper)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--ink-soft)",
                    cursor: "pointer",
                    padding: 0,
                    overflow: "hidden",
                    opacity: uploadingId === p.id ? 0.5 : 1,
                  }}
                >
                  {p.imageUrl ? (
                    <ProductoImagen
                      src={p.imageUrl}
                      alt={p.name || ""}
                      fit="contain"
                      fallback={
                        <span
                          style={{
                            width: "100%",
                            height: "100%",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            background: "var(--paper)",
                            color: "var(--ink-soft)",
                          }}
                        >
                          <ImageIcon size={26} />
                        </span>
                      }
                    />
                  ) : (
                    <ImageIcon size={26} />
                  )}
                </button>
                {p.imageUrl && (
                  <button
                    type="button"
                    onClick={(event) => { event.stopPropagation(); rowFileRefs.current[p.id]?.click(); }}
                    title="Cambiar foto"
                    aria-label={`Cambiar foto de ${p.name}`}
                    style={{ position: "absolute", bottom: 6, left: 6, zIndex: 2, width: 24, height: 24, borderRadius: "50%", border: "none", background: "rgba(0,0,0,0.58)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
                  >
                    <Camera size={12} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    await handleAutoBuscarFoto(p);
                  }}
                  title="Buscar foto automáticamente en supermercadosrd.com"
                  style={{
                    position: "absolute",
                    bottom: 6,
                    left: p.imageUrl ? 34 : 6,
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    border: "none",
                    background: "rgba(0,0,0,0.65)",
                    color: "#fde047",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <Sparkles size={12} />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setUrlPickerId(urlPickerId === p.id ? null : p.id);
                    setUrlValue("");
                    setUrlError(null);
                  }}
                  title="Agregar foto desde una URL"
                  style={{
                    position: "absolute",
                    bottom: 6,
                    right: 6,
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    border: "none",
                    background: "rgba(0,0,0,0.55)",
                    color: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <LinkIcon size={12} />
                </button>
                {p.imageUrl && (
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      const motivo = await confirm(`¿Quitar la foto de "${p.name}"?`, { requireReason: false });
                      if (motivo === false) return;
                      setUploadingId(p.id);
                      try {
                        await removeProductImage(p.id);
                      } finally {
                        setUploadingId(null);
                      }
                    }}
                    title="Quitar foto"
                    style={{
                      position: "absolute",
                      top: 6,
                      right: 6,
                      width: 24,
                      height: 24,
                      borderRadius: "50%",
                      border: "none",
                      background: "rgba(0,0,0,0.55)",
                      color: "#fff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
                {urlPickerId === p.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: "absolute",
                      inset: 0,
                      zIndex: 5,
                      background: "rgba(0,0,0,0.75)",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "center",
                      padding: 10,
                    }}
                  >
                    <input
                      autoFocus
                      placeholder="Pega la URL de una imagen"
                      value={urlValue}
                      onChange={(e) => setUrlValue(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleGuardarImagenPorUrl(p.id)}
                      style={{ width: "100%", padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 6, fontSize: 11.5, marginBottom: 6, boxSizing: "border-box" }}
                    />
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        onClick={() => handleGuardarImagenPorUrl(p.id)}
                        disabled={uploadingId === p.id}
                        style={{ flex: 1, padding: "5px 8px", fontSize: 11, fontWeight: 600, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer" }}
                      >
                        {uploadingId === p.id ? "Descargando…" : "Guardar"}
                      </button>
                      <button
                        onClick={() => {
                          setUrlPickerId(null);
                          setUrlError(null);
                        }}
                        style={{ padding: "5px 8px", fontSize: 11, background: "transparent", color: "#fff", border: "1px solid rgba(255,255,255,0.5)", borderRadius: 6, cursor: "pointer" }}
                      >
                        Cancelar
                      </button>
                    </div>
                    {urlError && <div style={{ marginTop: 6, fontSize: 10.5, color: "#ffb4b4" }}>{urlError}</div>}
                  </div>
                )}
              </div>

              <div style={{ padding: "9px 10px 10px", display: "flex", flexDirection: "column", flex: 1 }}>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 500,
                    lineHeight: 1.25,
                    minHeight: 32,
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }}
                >
                  {p.name}
                </div>
                <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 2, marginBottom: 8 }}>
                  {p.category} · por {p.unit}
                </div>

                {editandoPrecio ? (
                  <div
                    className="despensa-catalogo-precio"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="despensa-catalogo-precio-label">$</span>
                    <input
                      autoFocus
                      type="number"
                      step="0.01"
                      min="0"
                      inputMode="decimal"
                      aria-label={`Precio de ${p.name}`}
                      defaultValue={precioNum.toFixed(2)}
                      key={`edit-${p.id}-${p.price}`}
                      onBlur={(e) => {
                        handlePriceBlur(p.id, e.target.value);
                        setEditingPriceId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.currentTarget.blur();
                        } else if (e.key === "Escape") {
                          setEditingPriceId(null);
                        }
                      }}
                      className="despensa-mono despensa-catalogo-precio-input"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingPriceId(p.id);
                    }}
                    title="Toca para editar el precio"
                    aria-label={`Precio de ${p.name}: ${precioTexto}. Toca para editar`}
                    className="despensa-catalogo-precio"
                  >
                    <span className="despensa-catalogo-precio-label">Precio</span>
                    <span
                      className={`despensa-mono despensa-catalogo-precio-valor${precioNum <= 0 ? " despensa-catalogo-precio-valor--cero" : ""}`}
                    >
                      {precioTexto}
                    </span>
                  </button>
                )}

                <div className="despensa-catalogo-acciones">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAddToList(p.id);
                    }}
                    title="Agregar a orden de compra"
                    className="despensa-catalogo-btn-add"
                  >
                    <Plus size={14} />
                    <span>{agregadoId === p.id ? "Agregado" : "Agregar"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openConfig(p);
                    }}
                    title="Seguimiento de inventario"
                    className="despensa-catalogo-btn-icon"
                    style={{
                      background: p.seguimiento ? "var(--sage-bg)" : "transparent",
                      color: p.seguimiento ? "var(--sage)" : "var(--ink-soft)",
                      border: p.seguimiento ? "none" : "1px solid var(--line)",
                    }}
                  >
                    <Package size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (await confirm("¿Eliminar este producto del catálogo?")) deleteProduct(p.id);
                    }}
                    title="Eliminar producto"
                    className="despensa-catalogo-btn-icon"
                    style={{
                      background: "transparent",
                      color: "var(--stamp)",
                      border: "1px solid var(--line)",
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                {p.seguimiento && (() => {
                  const dias = diasRestantesProducto(p);
                  const unidades = unidadesRestantesProducto(p);
                  if (dias == null) return null;
                  const bajo = dias <= (p.diasAviso ?? 5) || (unidades != null && unidades <= 5);
                  const entidad = p.entidadId ? (entidades || []).find((e) => e.docId === p.entidadId) : null;
                  const esFarmacia = entidad?.type === "Farmacia" || /farmacia|hidalgos|medicament|pastilla|medicina|remedio|salud|dosis|tableta/i.test(`${p.name} ${p.category || ""}`);

                  return (
                    <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 3 }}>
                      <button
                        type="button"
                        onClick={() => openConfig(p)}
                        title="Editar o reasignar inventario"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 4,
                          fontSize: 10,
                          color: bajo ? "var(--stamp)" : "var(--ink-soft)",
                          fontWeight: bajo ? 600 : 500,
                          background: "transparent",
                          border: "none",
                          padding: "2px 0",
                          cursor: "pointer",
                          textAlign: "left",
                          width: "100%",
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                          {esFarmacia ? <Pill size={10} /> : <Clock size={10} />}
                          {unidades != null ? `${unidades} un.` : ""} {dias <= 0 ? "Agotado" : `${dias}d rest.`}
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          {p.pedidoAutomatico && (
                            <span title="Pedido automático a farmacia activo" style={{ fontSize: 8.5, padding: "1px 4px", borderRadius: 4, background: "var(--sage-bg)", color: "var(--sage)", fontWeight: 700 }}>
                              Auto
                            </span>
                          )}
                          <span style={{ fontSize: 9.5, color: "var(--sage)", fontWeight: 600, textDecoration: "underline" }}>
                            Ajustar
                          </span>
                        </span>
                      </button>
                      {bajo && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            pedirAFarmaciaDirecto(p, entidad);
                          }}
                          title="Pedir a farmacia por WhatsApp"
                          style={{
                            marginTop: 2,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 3,
                            padding: "3px 6px",
                            fontSize: 9.5,
                            fontWeight: 600,
                            borderRadius: 5,
                            background: "var(--sage-bg)",
                            color: "var(--sage)",
                            border: "1px solid var(--sage)",
                            cursor: "pointer",
                            width: "100%",
                          }}
                        >
                          <MessageCircle size={10} /> Pedir farmacia
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          ); })}
        </div>
      )}

      {configuringId && configForm && (() => {
        const producto = products.find((p) => p.id === configuringId);
        const dias = producto ? diasRestantesProducto(producto) : null;
        const unidades = producto ? unidadesRestantesProducto(producto) : null;
        const entidadActual = entidades.find((e) => e.docId === configForm.entidadId);
        const esFarmacia = entidadActual?.type === "Farmacia" || /farmacia|hidalgos|medicament|pastilla|medicina|remedio|salud|dosis|tableta/i.test(`${producto?.name || ""} ${producto?.category || ""} ${entidadActual?.name || ""}`);
        const bajo = (dias != null && dias <= (parseInt(configForm.diasAviso, 10) || 5)) || (unidades != null && unidades <= 5);

        const paqNum = Math.max(1, parseFloat(configForm.unidadesPorPaquete) || 30);
        const consumoNum = Math.max(0.25, parseFloat(configForm.consumoDiario) || 1);
        const unidadesBaseForm = Math.max(0, parseFloat(configForm.unidadesAjustadas) || 0);
        const fechaAjuste = configForm.fechaInicioAjuste || todayStr();
        const previewProducto = {
          seguimiento: true,
          unidadesDisponibles: unidadesBaseForm,
          fechaInicio: fechaAjuste,
          consumoDiario: consumoNum,
        };
        const previewUnidadesHoy = unidadesRestantesProducto(previewProducto) ?? 0;
        const previewDiasRestantes = diasRestantesProducto(previewProducto) ?? 0;
        const diasTrans = diasTranscurridosDesde(fechaAjuste);
        const diferencia = unidades != null ? Math.round((previewUnidadesHoy - unidades) * 100) / 100 : null;
        const [fy, fm, fd] = fechaAjuste.split("-");
        const fechaDisplay = fy && fm && fd ? `${fd}/${fm}/${fy}` : fechaAjuste;

        const actualizarUnidades = (nuevoValor) => {
          const limpio = Math.max(0, Math.round((Number(nuevoValor) || 0) * 100) / 100);
          setConfigForm((prev) => ({
            ...prev,
            unidadesAjustadas: String(limpio),
            ajusteTocado: true,
          }));
        };

        const modalNode = (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) closeConfig();
            }}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 1000,
              background: "rgba(0,0,0,0.48)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Inventario de ${producto?.name || "producto"}`}
              style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 14,
                padding: 18,
                width: "100%",
                maxWidth: 560,
                maxHeight: "90vh",
                overflowY: "auto",
                boxShadow: "0 18px 44px rgba(0,0,0,0.24)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, gap: 8 }}>
                <div className="despensa-tab-font" style={{ fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                  {esFarmacia ? <Pill size={17} color="var(--sage)" style={{ flexShrink: 0 }} /> : <Package size={17} color="var(--sage)" style={{ flexShrink: 0 }} />}
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    Inventario: {producto?.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={closeConfig}
                  aria-label="Cerrar"
                  style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 4, flexShrink: 0 }}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Banner de estado registrado actualmente */}
              {producto?.seguimiento && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "10px 14px",
                    borderRadius: 10,
                    background: bajo ? "var(--stamp-bg)" : "var(--sage-bg)",
                    border: bajo ? "1px solid var(--stamp)" : "1px solid var(--sage)",
                    color: bajo ? "var(--stamp)" : "var(--sage)",
                    marginBottom: 14,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {esFarmacia ? <Pill size={18} /> : <Clock size={18} />}
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>
                        {unidades != null
                          ? `Registrado hoy: ${unidades} unidad${unidades !== 1 ? "es" : ""}${esFarmacia ? " (pastillas/dosis)" : ""}`
                          : "Sin existencias registradas"}
                      </div>
                      <div style={{ fontSize: 11, opacity: 0.9 }}>
                        {dias == null
                          ? "Indica abajo cuántas unidades tienes disponibles para iniciar el conteo diario."
                          : dias <= 0
                          ? "¡Inventario agotado! Ajusta el stock si compraste o solicita reposición."
                          : `Alcanza para aproximadamente ${dias} día${dias !== 1 ? "s" : ""} (consumo: ${producto.consumoDiario || 1}/día).`}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {bajo && (
                      <span style={{ fontSize: 10.5, fontWeight: 700, padding: "3px 8px", borderRadius: 6, background: "var(--stamp)", color: "#fff" }}>
                        ¡Nivel Crítico!
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => pedirAFarmaciaDirecto(producto, entidadActual)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "6px 12px",
                        fontSize: 11.5,
                        fontWeight: 600,
                        background: "var(--sage)",
                        color: "#fff",
                        border: "none",
                        borderRadius: 7,
                        cursor: "pointer",
                        boxShadow: "0 1px 4px rgba(0,0,0,0.15)",
                      }}
                    >
                      <MessageCircle size={13} /> Pedir por WhatsApp
                    </button>
                  </div>
                </div>
              )}

              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 12, cursor: "pointer", fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={configForm.seguimiento}
                  onChange={(e) => setConfigForm({ ...configForm, seguimiento: e.target.checked })}
                />
                Activar seguimiento automático diario para este producto
              </label>

              {configForm.seguimiento && (
                <>
                  {/* Reglas de consumo */}
                  <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 14 }}>
                    <div>
                      <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>Unidades por caja/paq.</div>
                      <input
                        className="despensa-mono"
                        type="number"
                        min="1"
                        value={configForm.unidadesPorPaquete}
                        onChange={(e) => setConfigForm({ ...configForm, unidadesPorPaquete: e.target.value })}
                        style={{ width: "100%", padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)", boxSizing: "border-box" }}
                      />
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>Consumo por día</div>
                      <input
                        className="despensa-mono"
                        type="number"
                        min="0.25"
                        step="any"
                        value={configForm.consumoDiario}
                        onChange={(e) => setConfigForm({ ...configForm, consumoDiario: e.target.value })}
                        style={{ width: "100%", padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)", boxSizing: "border-box" }}
                      />
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>Avisar faltando (días)</div>
                      <input
                        className="despensa-mono"
                        type="number"
                        min="1"
                        value={configForm.diasAviso}
                        onChange={(e) => setConfigForm({ ...configForm, diasAviso: e.target.value })}
                        style={{ width: "100%", padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)", boxSizing: "border-box" }}
                      />
                    </div>
                  </div>

                  {/* Ajuste / Reasignación directa de inventario */}
                  <div style={{ marginBottom: 14, padding: 13, background: "var(--paper)", borderRadius: 10, border: "1px solid var(--sage)" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>
                        Ajustar o reasignar inventario
                      </div>
                      {unidades != null && configForm.ajusteTocado && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfigForm((prev) => ({
                              ...prev,
                              unidadesAjustadas: String(unidades),
                              fechaInicioAjuste: todayStr(),
                              ajusteTocado: false,
                            }))
                          }
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 11,
                            color: "var(--ink-soft)",
                            background: "transparent",
                            border: "none",
                            cursor: "pointer",
                            padding: 0,
                          }}
                        >
                          <RotateCcw size={11} /> Restaurar ({unidades} un.)
                        </button>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 10, lineHeight: 1.4 }}>
                      Escribe la cantidad exacta disponible para reemplazar el saldo actual (o suma una caja nueva). Desde esa fecha se descontará {consumoNum} unidad{consumoNum !== 1 ? "es" : ""} por día.
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                      <div>
                        <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>Unidades en inventario</div>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <button
                            type="button"
                            onClick={() => actualizarUnidades(unidadesBaseForm - 1)}
                            aria-label="Restar 1 unidad"
                            style={{ width: 32, height: 34, borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}
                          >
                            <Minus size={14} />
                          </button>
                          <input
                            className="despensa-mono"
                            type="number"
                            min="0"
                            step="any"
                            value={configForm.unidadesAjustadas}
                            onChange={(e) =>
                              setConfigForm((prev) => ({
                                ...prev,
                                unidadesAjustadas: e.target.value,
                                ajusteTocado: true,
                              }))
                            }
                            style={{ width: "100%", minWidth: 0, height: 34, padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 14, fontWeight: 700, textAlign: "center", background: "var(--card)", boxSizing: "border-box" }}
                          />
                          <button
                            type="button"
                            onClick={() => actualizarUnidades(unidadesBaseForm + 1)}
                            aria-label="Sumar 1 unidad"
                            style={{ width: 32, height: 34, borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>Contar desde la fecha</div>
                        <input
                          type="date"
                          max={todayStr()}
                          value={configForm.fechaInicioAjuste}
                          onChange={(e) =>
                            setConfigForm((prev) => ({
                              ...prev,
                              fechaInicioAjuste: e.target.value || todayStr(),
                              ajusteTocado: true,
                            }))
                          }
                          style={{ width: "100%", height: 34, padding: "6px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)", color: "var(--ink)", boxSizing: "border-box" }}
                        />
                      </div>
                    </div>

                    {/* Acciones rápidas de ajuste / caja */}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                      <button
                        type="button"
                        onClick={() => {
                          setConfigForm((prev) => ({
                            ...prev,
                            unidadesAjustadas: String(paqNum),
                            fechaInicioAjuste: todayStr(),
                            ajusteTocado: true,
                          }));
                        }}
                        style={{ padding: "5px 10px", fontSize: 11, fontWeight: 600, borderRadius: 7, border: "1px solid var(--sage)", background: "var(--sage)", color: "#fff", cursor: "pointer" }}
                      >
                        Reasignar a 1 caja nueva ({paqNum} un.)
                      </button>
                      <button
                        type="button"
                        onClick={() => actualizarUnidades(unidadesBaseForm + paqNum)}
                        style={{ padding: "5px 10px", fontSize: 11, fontWeight: 600, borderRadius: 7, border: "1px solid var(--sage)", background: "var(--sage-bg)", color: "var(--sage)", cursor: "pointer" }}
                      >
                        +1 caja (+{paqNum} un.)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfigForm((prev) => ({
                            ...prev,
                            unidadesAjustadas: "0",
                            fechaInicioAjuste: todayStr(),
                            ajusteTocado: true,
                          }));
                        }}
                        style={{ padding: "5px 10px", fontSize: 11, fontWeight: 500, borderRadius: 7, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink-soft)", cursor: "pointer" }}
                      >
                        Poner en 0
                      </button>
                    </div>

                    {/* Vista previa del conteo */}
                    <div style={{ padding: "8px 10px", borderRadius: 8, background: "var(--card)", border: "1px solid var(--line)", fontSize: 11.5, color: "var(--ink)" }}>
                      <div style={{ fontWeight: 600 }}>
                        Resultado hoy: <span className="despensa-mono">{previewUnidadesHoy}</span> unidad{previewUnidadesHoy !== 1 ? "es" : ""} · Alcanza para ~{previewDiasRestantes} día{previewDiasRestantes !== 1 ? "s" : ""}
                        {diferencia != null && diferencia !== 0 && (
                          <span style={{ marginLeft: 6, fontSize: 10.5, color: diferencia > 0 ? "var(--sage)" : "var(--stamp)" }}>
                            ({diferencia > 0 ? `+${diferencia}` : diferencia} vs. antes)
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 2 }}>
                        {diasTrans > 0
                          ? `Base de ${unidadesBaseForm} un. desde ${fechaDisplay} (ya pasaron ${diasTrans} día${diasTrans !== 1 ? "s" : ""}: -${Math.round(diasTrans * consumoNum * 100) / 100} un.).`
                          : `Desde ${fechaDisplay} se descontará ${consumoNum} unidad${consumoNum !== 1 ? "es" : ""} automáticamente cada día.`}
                      </div>
                    </div>
                  </div>

                  {/* Sección de Asociación con Farmacia */}
                  <div style={{ marginBottom: 14, padding: "12px", background: "var(--paper)", borderRadius: 10, border: "1px solid var(--line)" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, gap: 8, flexWrap: "wrap" }}>
                      <div style={{ fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", gap: 6, color: "var(--ink)" }}>
                        <Pill size={14} color="var(--sage)" /> Farmacia / Proveedor asociado
                      </div>
                      {(!entidadActual || !/hidalgos/i.test(entidadActual.name)) && (
                        <button
                          type="button"
                          onClick={asociarFarmaciaLosHidalgos}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "4px 10px",
                            fontSize: 11,
                            fontWeight: 600,
                            background: "var(--sage)",
                            color: "#fff",
                            border: "none",
                            borderRadius: 6,
                            cursor: "pointer",
                          }}
                        >
                          <Pill size={12} /> Asociar Farmacia Los Hidalgos
                        </button>
                      )}
                    </div>

                    <select
                      value={configForm.entidadId}
                      onChange={(e) => setConfigForm({ ...configForm, entidadId: e.target.value })}
                      style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)" }}
                    >
                      <option value="">Selecciona una entidad (o usa Farmacia Los Hidalgos)</option>
                      {entidades.map((e) => (
                        <option key={e.docId} value={e.docId}>
                          {e.name} {e.phone ? `· WhatsApp: ${e.phone}` : "(sin teléfono)"}
                        </option>
                      ))}
                    </select>

                    {entidadActual && (
                      <div style={{ marginTop: 8, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, fontSize: 11.5 }}>
                        <div>
                          WhatsApp: <strong style={{ color: "var(--ink)" }}>{entidadActual.phone || "No configurado"}</strong>
                          {entidadActual.address && <span style={{ color: "var(--ink-soft)", marginLeft: 6 }}>({entidadActual.address})</span>}
                        </div>
                        <button
                          type="button"
                          onClick={() => pedirAFarmaciaDirecto(producto, entidadActual)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "4px 10px",
                            fontSize: 11,
                            fontWeight: 600,
                            background: "var(--sage-bg)",
                            color: "var(--sage)",
                            border: "1px solid var(--sage)",
                            borderRadius: 6,
                            cursor: "pointer",
                          }}
                        >
                          <MessageCircle size={12} /> Probar mensaje WhatsApp
                        </button>
                      </div>
                    )}

                    {!entidadActual && (
                      <div style={{ marginTop: 6, fontSize: 11, color: "var(--ink-soft)" }}>
                        Haz clic en <strong>Asociar Farmacia Los Hidalgos</strong> para vincular el servicio de Telefarmacia a domicilio (WhatsApp: 809-541-4141).
                      </div>
                    )}
                  </div>

                  {/* Sección de Pedido Automático */}
                  <div style={{ marginBottom: 14, padding: "12px", background: configForm.pedidoAutomatico ? "var(--sage-bg)" : "var(--paper)", borderRadius: 10, border: configForm.pedidoAutomatico ? "1px solid var(--sage)" : "1px solid var(--line)" }}>
                    <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12.5, cursor: "pointer", fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={configForm.pedidoAutomatico}
                        onChange={(e) => setConfigForm({ ...configForm, pedidoAutomatico: e.target.checked })}
                        style={{ marginTop: 2 }}
                      />
                      <div>
                        <div>Pedir medicamento automáticamente cuando el inventario esté bajo</div>
                        <div style={{ fontSize: 11, fontWeight: 400, color: "var(--ink-soft)", marginTop: 2, lineHeight: 1.4 }}>
                          Cuando queden 5 o menos pastillas/unidades (o llegues a tu umbral de aviso), el sistema generará la orden a Farmacia Los Hidalgos y te notificará con el enlace de WhatsApp listo.
                        </div>
                      </div>
                    </label>

                    {configForm.pedidoAutomatico && (
                      <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10, borderTop: "1px solid var(--line)", paddingTop: 10 }}>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 8 }}>
                          <div>
                            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Cantidad a pedir (cajas)</div>
                            <input
                              className="despensa-mono"
                              type="number"
                              min="1"
                              value={configForm.cantidadPedidoAuto}
                              onChange={(e) => setConfigForm({ ...configForm, cantidadPedidoAuto: e.target.value })}
                              style={{ width: "100%", padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)", boxSizing: "border-box" }}
                            />
                          </div>
                          <div>
                            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Dirección de entrega</div>
                            <input
                              type="text"
                              placeholder="Ej. Calle Principal #12, Santo Domingo"
                              value={configForm.direccionPedidoAuto}
                              onChange={(e) => setConfigForm({ ...configForm, direccionPedidoAuto: e.target.value })}
                              style={{ width: "100%", padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)", boxSizing: "border-box" }}
                            />
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Notas para la farmacia (opcional)</div>
                          <input
                            type="text"
                            placeholder="Ej. Código de cliente/empleado, o llamar al timbre"
                            value={configForm.notasPedidoAuto}
                            onChange={(e) => setConfigForm({ ...configForm, notasPedidoAuto: e.target.value })}
                            style={{ width: "100%", padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)", boxSizing: "border-box" }}
                          />
                        </div>

                        {producto?.ultimoPedidoAutomatico && (
                          <div style={{ fontSize: 11, padding: "6px 10px", borderRadius: 6, background: "var(--card)", border: "1px solid var(--line)", color: "var(--ink)" }}>
                            <strong>Último pedido automático:</strong> {new Date(producto.ultimoPedidoAutomatico.fecha).toLocaleDateString()} a {producto.ultimoPedidoAutomatico.entidadName || "Farmacia"} ({producto.ultimoPedidoAutomatico.cantidad || 1} paquete(s)) · Estado: <strong>{producto.ultimoPedidoAutomatico.estado}</strong>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}

              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", paddingTop: 4 }}>
                <button
                  type="button"
                  onClick={closeConfig}
                  style={{ padding: "8px 16px", fontSize: 13, fontWeight: 500, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer" }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={saveConfig}
                  disabled={configSaving}
                  style={{ padding: "8px 18px", fontSize: 13, fontWeight: 600, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: configSaving ? "not-allowed" : "pointer" }}
                >
                  {configSaving ? "Guardando…" : "Guardar inventario"}
                </button>
              </div>
            </div>
          </div>
        );

        return typeof document !== "undefined" ? createPortal(modalNode, document.body) : modalNode;
      })()}


    </div>
  );
}
