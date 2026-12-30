import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Plus,
  Trash2,
  X,
  Check,
  ClipboardList,
  Download,
  Store,
  Search,
  ChevronDown,
  ChevronUp,
  Send,
  RotateCcw,
  Pencil,
  Package,
  ShoppingCart,
  ExternalLink,
  Camera,
  MapPin,
  CreditCard,
} from "lucide-react";
import {
  addOrdenCompra,
  updateOrdenCompra,
  deleteOrdenCompra,
  registrarCompraProducto,
  deleteHistorialCompra,
  addMovimiento,
  deleteMovimiento,
  agregarItemABorrador,
  watchMapaSupermercado,
  guardarMapaSupermercado,
  registrarUbicacionProductoMapa,
  updateEntidad,
} from "../lib/db";
import { confirm } from "../lib/confirm";
import { calcularSaldosCuentas, evaluarCuentasParaPago } from "../lib/cuentasSaldo";
import {
  normalizarClaveTienda,
  normalizarClaveProducto,
  normalizarMapa,
  calcularRutaCompra,
} from "../lib/mapaSupermercado";
import {
  calcularEquivalenciaPesos,
  calcularPuntosCompra,
  normalizarEstadoPuntos,
  resolverEntidadOrden,
  tieneTarjetaAfiliado,
} from "../lib/tarjetaAfiliado";
import ProductoImagen from "./ProductoImagen.jsx";
import EntidadLogoBadge, { resolverEntidadProducto } from "./EntidadLogoBadge.jsx";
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

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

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

function descargarCSV(orden) {
  const header = "Producto,Cantidad,Precio unitario,Subtotal\n";
  const rows = (orden.items || [])
    .map((it) => {
      const nombre = (it.productName || "").replace(/"/g, '""');
      const subtotal = (Number(it.precioUnitario) || 0) * (Number(it.cantidad) || 0);
      return `"${nombre}",${it.cantidad},${it.precioUnitario ?? ""},${subtotal.toFixed(2)}`;
    })
    .join("\n");
  const csv = "\uFEFF" + header + rows;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${orden.folio}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function OrdenesCompra({
  ordenes,
  products,
  entidades,
  categoriasGasto,
  cuentas = [],
  movimientos = [],
  prestamos = [],
  autoOpenOrdenId = null,
  onAutoOpenDone = null,
  onEscanearFactura = null,
}) {
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [seleccion, setSeleccion] = useState({}); // { productId: cantidad }
  const [proveedorId, setProveedorId] = useState("");
  const [notas, setNotas] = useState("");
  const [categoriaGasto, setCategoriaGasto] = useState("");
  const [fechaPlaneada, setFechaPlaneada] = useState("");
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [buscarAgregar, setBuscarAgregar] = useState("");
  const [busy, setBusy] = useState(null);
  const [modoCompraId, setModoCompraId] = useState(null);
  const [verHistorial, setVerHistorial] = useState(false);
  const [modalPagoOrden, setModalPagoOrden] = useState(null);
  const [compraFinalizadaInfo, setCompraFinalizadaInfo] = useState(null);
  const [mapaTiendaRaw, setMapaTiendaRaw] = useState(null);
  const [ordenarPorRuta, setOrdenarPorRuta] = useState(true);
  const [zonaFiltradaId, setZonaFiltradaId] = useState(null);
  const [productoParaUbicar, setProductoParaUbicar] = useState(null);
  const [avisoMapa, setAvisoMapa] = useState("");
  const [tarjetaModal, setTarjetaModal] = useState(null); // { entidadId, initialMode, checkoutOrden } | null
  const [pendingAutoPagoOrdenId, setPendingAutoPagoOrdenId] = useState(null);
  const caminataRef = useRef({ grabando: false, mx: 0, my: 0, pasos: 0, headingDeg: 0 });
  const handleEstadoCaminataChange = useCallback((st) => {
    caminataRef.current = st;
  }, []);

  const entidadTarjetaActiva = useMemo(() => {
    if (!tarjetaModal?.entidadId) return null;
    return (entidades || []).find((e) => e.docId === tarjetaModal.entidadId) || null;
  }, [entidades, tarjetaModal]);

  useEffect(() => {
    if (!autoOpenOrdenId) return;
    const targetId = typeof autoOpenOrdenId === "object" ? autoOpenOrdenId.id : autoOpenOrdenId;
    const iniciarPago = typeof autoOpenOrdenId === "object" && Boolean(autoOpenOrdenId.iniciarPago);
    const target = (ordenes || []).find((o) => o.id === targetId);
    if (target) {
      setVerHistorial(false);
      setModoCompraId(target.id);
      if (iniciarPago) setPendingAutoPagoOrdenId(target.id);
      if (onAutoOpenDone) onAutoOpenDone();
    }
  }, [autoOpenOrdenId, ordenes, onAutoOpenDone]);

  const ordenActivaMapa = modoCompraId ? (ordenes || []).find((o) => o.id === modoCompraId) : null;
  const tiendaKeyActiva = ordenActivaMapa
    ? normalizarClaveTienda(ordenActivaMapa.proveedorId, ordenActivaMapa.proveedorNombre)
    : null;
  const tiendaNombreActiva = ordenActivaMapa?.proveedorNombre || "Supermercado";

  useEffect(() => {
    setZonaFiltradaId(null);
    setProductoParaUbicar(null);
    setAvisoMapa("");
    if (!tiendaKeyActiva) {
      setMapaTiendaRaw(null);
      return;
    }
    const unsub = watchMapaSupermercado(
      tiendaKeyActiva,
      (docData) => setMapaTiendaRaw(docData),
      () => {}
    );
    return () => unsub && unsub();
  }, [tiendaKeyActiva]);

  const mapaActivo = useMemo(
    () => normalizarMapa(mapaTiendaRaw, tiendaKeyActiva, tiendaNombreActiva),
    [mapaTiendaRaw, tiendaKeyActiva, tiendaNombreActiva]
  );

  const rutaCompra = useMemo(
    () => calcularRutaCompra(ordenActivaMapa?.items || [], mapaActivo),
    [ordenActivaMapa, mapaActivo]
  );

  const guardarUbicacionProducto = async ({ productKey, productId, productName, zonaId, estante, x, y, ordenRecorrido }) => {
    if (!tiendaKeyActiva || !productKey) return;
    const zonaObj = mapaActivo.zonas.find((z) => z.id === zonaId);
    try {
      await registrarUbicacionProductoMapa(tiendaKeyActiva, {
        tiendaNombre: tiendaNombreActiva,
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

  const guardarPlanoTienda = async (nuevasZonas) => {
    if (!tiendaKeyActiva) return;
    await guardarMapaSupermercado(tiendaKeyActiva, {
      tiendaNombre: tiendaNombreActiva,
      zonas: nuevasZonas,
    });
    setAvisoMapa("Plano del supermercado guardado");
    setTimeout(() => setAvisoMapa(""), 2600);
  };

  const guardarTrazoCaminadoTienda = async ({ trazoCaminado, etiquetasCaminadas }) => {
    if (!tiendaKeyActiva) return;
    await guardarMapaSupermercado(tiendaKeyActiva, {
      tiendaNombre: tiendaNombreActiva,
      trazoCaminado,
      etiquetasCaminadas,
    });
    setAvisoMapa("Recorrido guardado en el mapa");
    setTimeout(() => setAvisoMapa(""), 2600);
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q));
  }, [products, search]);

  const toggleSeleccion = (productId) => {
    setSeleccion((prev) => {
      const next = { ...prev };
      if (next[productId] != null) delete next[productId];
      else next[productId] = 1;
      return next;
    });
  };

  const cambiarCantidad = (productId, cantidad) => {
    setSeleccion((prev) => ({ ...prev, [productId]: cantidad }));
  };

  const resetForm = () => {
    setSeleccion({});
    setProveedorId("");
    setNotas("");
    setCategoriaGasto("");
    setFechaPlaneada("");
    setSearch("");
    setFormError(null);
  };

  const crearOrden = async () => {
    const items = Object.entries(seleccion)
      .filter(([, cant]) => cant > 0)
      .map(([productId, cantidad]) => {
        const p = products.find((pr) => pr.id === productId);
        return { productId, productName: p?.name || "", cantidad: Number(cantidad), precioUnitario: p?.price ?? null };
      });
    if (items.length === 0) {
      setFormError("Selecciona al menos un producto");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const proveedor = entidades.find((e) => e.docId === proveedorId);
      await addOrdenCompra({
        items,
        proveedorId: proveedorId || null,
        proveedorNombre: proveedor ? proveedor.name : "",
        notas: notas.trim(),
        categoriaGasto: categoriaGasto || null,
        fechaPlaneada: fechaPlaneada || null,
      });
      resetForm();
      setShowForm(false);
    } catch (err) {
      setFormError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const solicitarAProveedor = async (orden) => {
    if (!orden.proveedorId) {
      alert("Esta orden no tiene proveedor asignado. Edítala o crea una nueva con proveedor seleccionado.");
      return;
    }
    setBusy(orden.id);
    try {
      descargarCSV(orden);
      await updateOrdenCompra(orden.id, { estado: "Enviada a proveedor", modalidad: "Proveedor" });
    } finally {
      setBusy(null);
    }
  };

  const iniciarCompraPresencial = async (orden) => {
    setBusy(orden.id);
    try {
      await updateOrdenCompra(orden.id, {
        estado: "Compra presencial",
        modalidad: "Presencial",
        items: orden.items.map((it) => ({ ...it, comprado: it.comprado || false })),
      });
      setModoCompraId(orden.id);
    } finally {
      setBusy(null);
    }
  };

  const cancelarCompraPresencial = async (orden) => {
    setBusy(orden.id);
    try {
      await updateOrdenCompra(orden.id, { estado: "Borrador", modalidad: null });
    } finally {
      setBusy(null);
    }
  };

  const toggleCompradoItem = async (orden, idx) => {
    const itemActual = (orden.items || [])[idx];
    const seraComprado = !itemActual?.comprado;
    const compradosAntes = (orden.items || []).filter((it) => it.comprado).length;
    const nuevosItems = orden.items.map((it, i) => (i === idx ? { ...it, comprado: seraComprado } : it));
    await updateOrdenCompra(orden.id, { items: nuevosItems });

    // Aprendizaje automático de recorrido y sugerencia rápida de mapeo al marcar un producto
    if (seraComprado && itemActual && modoCompraId === orden.id && tiendaKeyActiva) {
      const secuenciaPick = compradosAntes + 1;
      const entry = rutaCompra.enriquecidos.find((e) => e.originalIdx === idx);
      const productKey = entry?.productKey || normalizarClaveProducto(itemActual.productId, itemActual.productName);
      const productoCatalogo = itemActual.productId
        ? (products || []).find((p) => p.id === itemActual.productId)
        : null;

      const cam = caminataRef.current;
      const tienePinCaminado = Boolean(
        entry?.ubicacion &&
          Number.isFinite(Number(entry.ubicacion.mx)) &&
          Number.isFinite(Number(entry.ubicacion.my))
      );

      if (cam?.grabando) {
        registrarUbicacionProductoMapa(tiendaKeyActiva, {
          tiendaNombre: tiendaNombreActiva,
          zonasDefault: mapaActivo.zonas,
          productKey,
          productId: itemActual.productId || null,
          productName: itemActual.productName || "",
          ordenRecorrido: secuenciaPick,
          mx: cam.mx,
          my: cam.my,
        }).catch(() => {});
        setAvisoMapa(`Pin fijado en tu recorrido: "${itemActual.productName}"`);
        setTimeout(() => setAvisoMapa(""), 2400);
        if (productoParaUbicar?.productKey === productKey) {
          setProductoParaUbicar(null);
        }
      } else {
        // Guarda automáticamente el orden real de recogida para optimizar la próxima visita
        registrarUbicacionProductoMapa(tiendaKeyActiva, {
          tiendaNombre: tiendaNombreActiva,
          zonasDefault: mapaActivo.zonas,
          productKey,
          productId: itemActual.productId || null,
          productName: itemActual.productName || "",
          ordenRecorrido: secuenciaPick,
        }).catch(() => {});

        // Si aún no tiene pasillo ni pin caminado, ofrecer ubicarlo en 1 toque
        if (!entry?.estaMapeado && !tienePinCaminado) {
          setProductoParaUbicar({
            productKey,
            productId: itemActual.productId || null,
            productName: itemActual.productName || "",
            categoria: productoCatalogo?.category || orden.categoriaGasto || "",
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

  const eliminarItemOrden = async (orden, idx) => {
    const nuevosItems = orden.items.filter((_, i) => i !== idx);
    await updateOrdenCompra(orden.id, { items: nuevosItems });
  };

  const confirmarEliminarItemOrden = async (orden, idx, item) => {
    const nombre = item?.productName || "este artículo";
    const ok = await confirm(`¿Seguro que deseas borrar "${nombre}" de esta orden de compra?`, {
      confirmLabel: "Borrar",
      danger: true,
    });
    if (!ok) return;
    await eliminarItemOrden(orden, idx);
  };

  const cambiarCantidadItem = async (orden, idx, cantidad) => {
    const cant = Math.max(1, parseInt(cantidad, 10) || 1);
    const nuevosItems = orden.items.map((it, i) => (i === idx ? { ...it, cantidad: cant } : it));
    await updateOrdenCompra(orden.id, { items: nuevosItems });
  };

  const agregarProductoAOrden = async (orden, product) => {
    await agregarItemABorrador(orden, { productId: product.id, productName: product.name, precioUnitario: product.price });
    setBuscarAgregar("");
  };

  const cambiarProveedorOrden = async (orden, proveedorId) => {
    const proveedor = entidades.find((e) => e.docId === proveedorId);
    await updateOrdenCompra(orden.id, { proveedorId: proveedorId || null, proveedorNombre: proveedor ? proveedor.name : "" });
  };

  const cambiarPlaneacionOrden = async (orden, fields) => {
    await updateOrdenCompra(orden.id, fields);
  };

  const finalizarCompraPresencial = async (orden, cuentaOrigen = null) => {
    setBusy(orden.id);
    try {
      const fecha = todayStr();
      const historialIds = [];
      for (const it of orden.items) {
        if (it.comprado && it.productId) {
          const ref = await registrarCompraProducto({ productId: it.productId, productName: it.productName, fecha, cantidad: it.cantidad });
          if (ref?.id) historialIds.push(ref.id);
        }
      }
      const total = orden.items
        .filter((it) => it.comprado)
        .reduce((s, it) => s + (Number(it.precioUnitario) || 0) * (Number(it.cantidad) || 0), 0);
      const entidadCompraPrev = resolverEntidadOrden(orden, entidades, products);
      let movimientoId = null;
      if (total > 0) {
        const ref = await addMovimiento({
          type: "Gasto",
          category: orden.categoriaGasto || "Compra de Supermercado",
          amount: total,
          description: `Compra de Supermercado${entidadCompraPrev?.name ? ` · ${entidadCompraPrev.name}` : ""} - ${orden.folio}`,
          date: fecha,
          clasificacion: "Variable",
          metodoPago: cuentaOrigen ? "Transferencia" : "Efectivo",
          entidadId: entidadCompraPrev?.docId || orden.proveedorId || null,
          entidadName: entidadCompraPrev?.name || orden.proveedorNombre || "",
          cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
          cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
        });
        movimientoId = ref?.id || null;
      }
      await updateOrdenCompra(orden.id, {
        estado: "Completada",
        fechaCompletada: fecha,
        historialIds,
        movimientoId,
      });

      // Acumular puntos automáticamente si el comercio tiene tarjeta con reglas activas
      let puntosAfiliado = null;
      try {
        const entidadCompra = resolverEntidadOrden(orden, entidades, products);
        const tarjeta = entidadCompra?.tarjetaAfiliado;
        if (entidadCompra?.docId && total > 0 && tarjeta?.reglasPuntos?.habilitado) {
          const ganados = calcularPuntosCompra(total, tarjeta.reglasPuntos);
          if (ganados > 0) {
            const actual = normalizarEstadoPuntos(tarjeta.puntos);
            const nuevoSaldo = Math.round((actual.saldo + ganados) * 100) / 100;
            const ahora = new Date().toISOString();
            const entrada = {
              id: `${Date.now()}`,
              fecha: ahora,
              tipo: "acumulacion",
              puntos: ganados,
              montoCompra: total,
              equivalentePesos: calcularEquivalenciaPesos(ganados, tarjeta.reglasPuntos),
              nota: `Compra presencial ${orden.folio || ""}`.trim(),
            };
            await updateEntidad(entidadCompra.docId, {
              tarjetaAfiliado: {
                ...tarjeta,
                puntos: {
                  saldo: nuevoSaldo,
                  historial: [entrada, ...actual.historial].slice(0, 60),
                },
                updatedAt: ahora,
              },
            });
            puntosAfiliado = {
              puntos: ganados,
              saldo: nuevoSaldo,
              nombreTarjeta: tarjeta.nombre || entidadCompra.name || "tarjeta de afiliado",
            };
          }
        }
      } catch {
        // No bloquear el cierre de la compra si falla el registro de puntos
      }

      setCompraFinalizadaInfo({
        orden: { ...orden, estado: "Completada", historialIds, movimientoId },
        total,
        puntosAfiliado,
      });
    } finally {
      setBusy(null);
    }
  };

  const solicitarFinalizarCompra = async (orden, cerrarModoCompra = false) => {
    const total = (orden.items || [])
      .filter((it) => it.comprado)
      .reduce((s, it) => s + (Number(it.precioUnitario) || 0) * (Number(it.cantidad) || 0), 0);
    if (total > 0 && (cuentas || []).length > 0) {
      setModalPagoOrden({ orden, total, cuentaOrigenId: "", cerrarModoCompra, error: null });
      return;
    }
    await finalizarCompraPresencial(orden, null);
    if (cerrarModoCompra) setModoCompraId(null);
  };

  useEffect(() => {
    if (!pendingAutoPagoOrdenId) return;
    const target = (ordenes || []).find((o) => o.id === pendingAutoPagoOrdenId);
    if (target) {
      setPendingAutoPagoOrdenId(null);
      solicitarFinalizarCompra(target, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAutoPagoOrdenId, ordenes]);

  const renderModalTarjetaAfiliado = () =>
    entidadTarjetaActiva ? (
      <TarjetaAfiliadoModal
        entidad={entidadTarjetaActiva}
        initialMode={tarjetaModal?.initialMode || "ver"}
        onClose={() => setTarjetaModal(null)}
        checkoutFlow={
          tarjetaModal?.checkoutOrden
            ? {
                onContinuarPago: () => {
                  const ord = tarjetaModal.checkoutOrden;
                  setTarjetaModal(null);
                  solicitarFinalizarCompra(ord, true);
                },
                onSeguirComprando: () => setTarjetaModal(null),
              }
            : null
        }
      />
    ) : null;

  const renderModalPagoOrden = () => {
    if (!modalPagoOrden) return null;
    const { orden, total, cuentaOrigenId, cerrarModoCompra, error } = modalPagoOrden;
    const evalCuentas = evaluarCuentasParaPago(cuentas || [], movimientos || [], total, {}, prestamos || []);
    const cuentaSel =
      cuentaOrigenId && cuentaOrigenId !== "__SIN_CUENTA__"
        ? evalCuentas.cuentas.find((c) => c.id === cuentaOrigenId) || null
        : null;
    const saldoInsuficiente = !!(cuentaSel && !cuentaSel.suficiente);
    const deshabilitado = busy === orden.id || !cuentaOrigenId || saldoInsuficiente;

    const modalEl = (
      <div
        onClick={() => setModalPagoOrden(null)}
        style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", zIndex: 99999, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ background: "var(--card)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: 14, padding: "16px 18px", maxWidth: 420, width: "100%", boxShadow: "0 20px 40px rgba(0,0,0,0.4)" }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
            <div style={{ fontSize: 14.5, fontWeight: 700 }}>Cuenta de origen para esta compra</div>
            <button type="button" onClick={() => setModalPagoOrden(null)} style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer" }}>
              <X size={16} />
            </button>
          </div>
          <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 10 }}>
            {orden.folio} · Total comprado: <strong className="despensa-mono" style={{ color: "var(--ink)" }}>{formatMoney(total)}</strong>
          </div>
          <select
            value={cuentaOrigenId}
            onChange={(e) => setModalPagoOrden((prev) => ({ ...prev, cuentaOrigenId: e.target.value, error: null }))}
            style={{ width: "100%", padding: "9px 10px", border: `1px solid ${!cuentaOrigenId ? "var(--amber)" : saldoInsuficiente ? "var(--stamp)" : "var(--line)"}`, borderRadius: 8, fontSize: 12.5, background: "var(--paper)", marginBottom: 8 }}
          >
            <option value="">— Selecciona la cuenta de origen —</option>
            {evalCuentas.cuentas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} ({c.entidadName || "Banco"}) — Disp: {formatMoney(c.saldoDisponible)} {c.suficiente ? "✓ Cubre" : `(Faltan ${formatMoney(c.faltante)})`}
              </option>
            ))}
            <option value="__SIN_CUENTA__">Efectivo / Sin descontar de mis cuentas</option>
          </select>
          {cuentaSel && (
            <div style={{ fontSize: 11.5, marginBottom: 8, fontWeight: 600, color: cuentaSel.suficiente ? "var(--sage)" : "var(--stamp)" }}>
              {cuentaSel.suficiente
                ? `Disponible: ${formatMoney(cuentaSel.saldoDisponible)} → Quedará en ${formatMoney(cuentaSel.saldoDisponible - total)}`
                : `Saldo insuficiente en ${cuentaSel.nombre}: solo tienes ${formatMoney(cuentaSel.saldoDisponible)} disponibles.`}
            </div>
          )}
          {error && <div style={{ fontSize: 11.5, color: "var(--stamp)", marginBottom: 8 }}>{error}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button
              type="button"
              onClick={() => setModalPagoOrden(null)}
              style={{ flex: 1, padding: "9px 14px", borderRadius: 8, border: "1px solid var(--line)", background: "transparent", color: "var(--ink-soft)", fontSize: 12.5, cursor: "pointer" }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deshabilitado}
              onClick={async () => {
                if (cuentaSel) {
                  const saldos = calcularSaldosCuentas(cuentas || [], movimientos || [], prestamos || []);
                  const disp = saldos[cuentaSel.id]?.saldoDisponible || 0;
                  if (disp + 0.001 < total) {
                    setModalPagoOrden((prev) => ({ ...prev, error: `Fondos insuficientes en ${cuentaSel.nombre}` }));
                    return;
                  }
                }
                const cta = cuentaSel;
                const ord = orden;
                const cerrar = cerrarModoCompra;
                setModalPagoOrden(null);
                await finalizarCompraPresencial(ord, cta);
                if (cerrar) setModoCompraId(null);
              }}
              style={{
                flex: 2,
                padding: "9px 14px",
                borderRadius: 8,
                border: "none",
                background: deshabilitado ? "var(--line)" : "var(--sage)",
                color: "#fff",
                fontWeight: 600,
                fontSize: 12.5,
                cursor: deshabilitado ? "not-allowed" : "pointer",
              }}
            >
              Confirmar y finalizar
            </button>
          </div>
        </div>
      </div>
    );
    return typeof document !== "undefined" ? createPortal(modalEl, document.body) : modalEl;
  };

  const renderModalCompraFinalizada = () => {
    if (!compraFinalizadaInfo) return null;
    const { orden, total } = compraFinalizadaInfo;
    const modalEl = (
      <div
        onClick={() => setCompraFinalizadaInfo(null)}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.65)",
          zIndex: 100000,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            background: "var(--card)",
            color: "var(--ink)",
            border: "1px solid var(--sage)",
            borderRadius: 16,
            padding: "22px 20px",
            maxWidth: 400,
            width: "100%",
            textAlign: "center",
            boxShadow: "0 20px 44px rgba(0,0,0,0.42)",
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: "50%",
              background: "var(--sage-bg)",
              color: "var(--sage)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 12,
            }}
          >
            <Check size={26} strokeWidth={2.5} />
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>
            Compra finalizada
          </div>
          {compraFinalizadaInfo.puntosAfiliado && (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "5px 11px",
                borderRadius: 99,
                background: "var(--amber-bg)",
                color: "var(--amber)",
                fontSize: 12,
                fontWeight: 700,
                marginBottom: 10,
              }}
            >
              <span>
                +{compraFinalizadaInfo.puntosAfiliado.puntos} pts acumulados en{" "}
                {compraFinalizadaInfo.puntosAfiliado.nombreTarjeta} (total:{" "}
                {compraFinalizadaInfo.puntosAfiliado.saldo} pts)
              </span>
            </div>
          )}
          <div style={{ fontSize: 12.5, color: "var(--ink-soft)", lineHeight: 1.5, marginBottom: 18 }}>
            {orden?.folio ? `${orden.folio}` : "Tu orden"} quedó completada
            {Number(total) > 0 ? ` (${formatMoney(total)})` : ""}. Escanea la factura para registrar el gasto exacto y actualizar los precios en tu catálogo.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {onEscanearFactura && (
              <button
                type="button"
                onClick={() => {
                  const ord = orden;
                  setCompraFinalizadaInfo(null);
                  setModoCompraId(null);
                  onEscanearFactura(ord);
                }}
                style={{
                  width: "100%",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "11px 16px",
                  fontSize: 13.5,
                  fontWeight: 600,
                  background: "var(--sage)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 10,
                  cursor: "pointer",
                }}
              >
                <Camera size={16} /> Escanear factura
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCompraFinalizadaInfo(null);
                setModoCompraId(null);
              }}
              style={{
                width: "100%",
                padding: "9px 14px",
                fontSize: 12.5,
                fontWeight: 500,
                background: "transparent",
                color: "var(--ink-soft)",
                border: "1px solid var(--line)",
                borderRadius: 10,
                cursor: "pointer",
              }}
            >
              Listo
            </button>
          </div>
        </div>
      </div>
    );
    return typeof document !== "undefined" ? createPortal(modalEl, document.body) : modalEl;
  };

  const revertirCompletada = async (orden) => {
    if (!(await confirm("Esto deshace el gasto y el historial registrados por esta compra, y la regresa al checklist para que la ajustes. ¿Continuar?"))) return;
    setBusy(orden.id);
    try {
      for (const hId of orden.historialIds || []) {
        await deleteHistorialCompra(hId).catch(() => {});
      }
      if (orden.movimientoId) {
        await deleteMovimiento(orden.movimientoId).catch(() => {});
      }
      await updateOrdenCompra(orden.id, {
        estado: "Compra presencial",
        modalidad: "Presencial",
        historialIds: [],
        movimientoId: null,
      });
      setModoCompraId(orden.id);
    } finally {
      setBusy(null);
    }
  };

  const totalSeleccionado = Object.entries(seleccion).reduce((s, [id, cant]) => {
    const p = products.find((pr) => pr.id === id);
    return s + (p?.price || 0) * (Number(cant) || 0);
  }, 0);

  const ordenEnModoCompra = modoCompraId ? (ordenes || []).find((o) => o.id === modoCompraId) : null;
  if (ordenEnModoCompra) {
    const items = ordenEnModoCompra.items || [];
    const totalItems = items.length;
    const compradosCount = items.filter((it) => it.comprado).length;
    const busyThis = busy === ordenEnModoCompra.id;
    const entidadModoCompra = resolverEntidadOrden(ordenEnModoCompra, entidades, products);
    const tieneTarjetaModoCompra = tieneTarjetaAfiliado(entidadModoCompra);
    return (
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <button
            onClick={() => setModoCompraId(null)}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", cursor: "pointer", flexShrink: 0 }}
          >
            <ChevronUp size={18} style={{ transform: "rotate(-90deg)" }} />
          </button>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {ordenEnModoCompra.proveedorNombre || "Compra presencial"}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>
              {ordenEnModoCompra.folio} · {compradosCount} de {totalItems} comprados
            </div>
          </div>
          {entidadModoCompra && (
            <button
              type="button"
              onClick={() =>
                setTarjetaModal({
                  entidadId: entidadModoCompra.docId,
                  initialMode: tieneTarjetaModoCompra ? "ver" : "editar",
                })
              }
              title={
                tieneTarjetaModoCompra
                  ? `Mostrar ${entidadModoCompra.tarjetaAfiliado?.nombre || "tarjeta de afiliado"} en caja`
                  : `Asociar tarjeta de afiliado a ${entidadModoCompra.name}`
              }
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 12px",
                fontSize: 12.5,
                fontWeight: 600,
                background: tieneTarjetaModoCompra ? "var(--blue)" : "var(--blue-bg)",
                color: tieneTarjetaModoCompra ? "#fff" : "var(--blue)",
                border: tieneTarjetaModoCompra ? "none" : "1px solid var(--blue)",
                borderRadius: 9,
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              <CreditCard size={15} />
              <span>
                {tieneTarjetaModoCompra
                  ? entidadModoCompra.tarjetaAfiliado?.nombre || "Tarjeta"
                  : "Asociar tarjeta"}
              </span>
            </button>
          )}
        </div>

        <div style={{ height: 8, background: "var(--line-soft)", borderRadius: 4, overflow: "hidden", marginBottom: 14 }}>
          <div
            style={{
              height: "100%",
              width: totalItems > 0 ? `${(compradosCount / totalItems) * 100}%` : "0%",
              background: "var(--sage)",
              borderRadius: 4,
              transition: "width 0.25s",
            }}
          />
        </div>

        {/* Mapa indoor interactivo tipo retail + ruta inteligente */}
        <MapaSupermercado
          tiendaNombre={tiendaNombreActiva}
          mapa={mapaActivo}
          ruta={rutaCompra}
          zonaFiltradaId={zonaFiltradaId}
          onSelectZonaFiltro={setZonaFiltradaId}
          productoParaUbicar={productoParaUbicar}
          onCancelarUbicar={() => setProductoParaUbicar(null)}
          onGuardarUbicacionProducto={guardarUbicacionProducto}
          onGuardarPlano={guardarPlanoTienda}
          onGuardarTrazoCaminado={guardarTrazoCaminadoTienda}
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
              marginBottom: 12,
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
                marginBottom: 10,
                padding: "6px 10px",
                borderRadius: 8,
                background: "var(--paper)",
                border: "1px solid var(--line)",
                fontSize: 12,
              }}
            >
              <span style={{ fontWeight: 600, color: "var(--ink)" }}>
                Filtrando pasillo: {zFil.nombre}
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

        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 90 }}>
          {items.length === 0 && (
            <div style={{ fontSize: 13, color: "var(--ink-soft)", textAlign: "center", padding: "2rem 0" }}>Sin productos en esta orden.</div>
          )}
          {(() => {
            const listaBase = ordenarPorRuta ? rutaCompra.ordenados : rutaCompra.enriquecidos;
            const listaVisible = zonaFiltradaId
              ? listaBase.filter((e) => e.zona?.id === zonaFiltradaId)
              : listaBase;

            if (items.length > 0 && listaVisible.length === 0) {
              return (
                <div style={{ fontSize: 12.5, color: "var(--ink-soft)", textAlign: "center", padding: "1.5rem 0" }}>
                  No hay productos de esta orden ubicados en este pasillo todavía. Toca el ícono de ubicación en cualquier producto para asignarlo aquí.
                </div>
              );
            }

            return listaVisible.map((entry) => {
              const it = entry.item;
              const idx = entry.originalIdx;
              const producto = it.productId ? (products || []).find((p) => p.id === it.productId) : null;
              const entidadProducto =
                resolverEntidadProducto(producto, entidades) ||
                resolverEntidadProducto({ tienda: it.tienda, urlReferencia: it.enlace }, entidades);
              const imgSrc = it.imagenUrl || producto?.imageUrl || "";
              const esImgExterna = Boolean(it.imagenUrl);
              const estaSeleccionadoUbicar = productoParaUbicar?.productKey === entry.productKey;
              const tienePinCaminado = Boolean(
                entry.ubicacion &&
                  Number.isFinite(Number(entry.ubicacion.mx)) &&
                  Number.isFinite(Number(entry.ubicacion.my))
              );
              const ubicadoEnMapa = entry.estaMapeado || tienePinCaminado;

              const puedeBorrarItem =
                ordenEnModoCompra.estado !== "Completada" && ordenEnModoCompra.estado !== "Cancelada";

              return (
                <SwipeableRow
                  key={`${ordenEnModoCompra.id}-${idx}-${it.productId || it.productName}`}
                  direction="right"
                  borderRadius={12}
                  background="transparent"
                  deleteLabel="Borrar"
                  disabled={!puedeBorrarItem}
                  onDelete={() => confirmarEliminarItemOrden(ordenEnModoCompra, idx, it)}
                >
                  <div
                    onClick={() => toggleCompradoItem(ordenEnModoCompra, idx)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleCompradoItem(ordenEnModoCompra, idx);
                      }
                    }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    width: "100%",
                    textAlign: "left",
                    background: it.comprado ? "var(--sage-bg)" : "var(--card)",
                    border: estaSeleccionadoUbicar
                      ? "1.5px solid var(--blue)"
                      : it.comprado
                      ? "1px solid var(--sage)"
                      : "1px solid var(--line)",
                    borderRadius: 12,
                    padding: 12,
                    cursor: "pointer",
                  }}
                >
                  <div style={{ position: "relative", flexShrink: 0 }}>
                    <div
                      style={{
                        width: 54,
                        height: 54,
                        borderRadius: 10,
                        background: imgSrc && esImgExterna ? "#ffffff" : "var(--line-soft)",
                        border: imgSrc && esImgExterna ? "1px solid var(--line)" : "none",
                        padding: imgSrc && esImgExterna ? 3 : 0,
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
                          fallback={<Package size={24} style={{ color: "var(--ink-soft)" }} />}
                        />
                      ) : (
                        <Package size={24} style={{ color: "var(--ink-soft)" }} />
                      )}
                    </div>
                    {entidadProducto && (
                      <EntidadLogoBadge
                        entidad={entidadProducto}
                        size={20}
                        borderColor="var(--card)"
                        style={{ position: "absolute", right: -4, bottom: -4, zIndex: 2 }}
                      />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 600, textDecoration: it.comprado ? "line-through" : "none", color: it.comprado ? "var(--ink-soft)" : "var(--ink)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span>{it.productName}</span>
                      {it.enlace && (
                        <a
                          href={it.enlace}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title="Ver en SupermercadosRD"
                          style={{ color: "var(--sage)", display: "inline-flex", alignItems: "center" }}
                        >
                          <ExternalLink size={13} />
                        </a>
                      )}
                    </div>
                    <div className="despensa-mono" style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 2 }}>
                      {it.presentacion ? `${it.presentacion} · ` : ""}x{it.cantidad}
                      {it.precioUnitario != null && ` · ${formatMoney(it.precioUnitario * it.cantidad)}`}
                    </div>
                    <div style={{ fontSize: 11.5, marginTop: 3, color: ubicadoEnMapa && !it.comprado ? "var(--blue)" : "var(--ink-soft)", fontWeight: ubicadoEnMapa ? 500 : 400 }}>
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
                      ) : entry.ordenRecorrido != null ? (
                        "Orden aprendido · Toca el pin para fijar pasillo"
                      ) : (
                        "Sin ubicar en el mapa"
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
                              categoria: producto?.category || ordenEnModoCompra.categoriaGasto || "",
                              zonaId: entry.zona?.id || null,
                              estante: entry.ubicacion?.estante || "",
                            }
                      );
                    }}
                    title={ubicadoEnMapa ? "Cambiar ubicación en el plano" : "Ubicar producto en el mapa"}
                    aria-label={`Ubicar ${it.productName} en el mapa`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: 34,
                      height: 34,
                      borderRadius: 9,
                      flexShrink: 0,
                      border: estaSeleccionadoUbicar
                        ? "1px solid var(--blue)"
                        : "1px solid var(--line)",
                      background: estaSeleccionadoUbicar
                        ? "var(--blue)"
                        : ubicadoEnMapa
                        ? "var(--blue-bg)"
                        : "var(--paper)",
                      color: estaSeleccionadoUbicar
                        ? "#fff"
                        : ubicadoEnMapa
                        ? "var(--blue)"
                        : "var(--ink-soft)",
                      cursor: "pointer",
                    }}
                  >
                    <MapPin size={15} />
                  </button>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: 38,
                      height: 38,
                      borderRadius: "50%",
                      flexShrink: 0,
                      border: it.comprado ? "none" : "2px solid var(--line)",
                      background: it.comprado ? "var(--sage)" : "transparent",
                      color: "#fff",
                    }}
                  >
                    {it.comprado && <Check size={20} />}
                  </div>
                  </div>
                </SwipeableRow>
              );
            });
          })()}
        </div>

        <div style={{ position: "sticky", bottom: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
          {ordenEnModoCompra.estado === "Borrador" && (
            <>
              <button
                onClick={() => solicitarAProveedor(ordenEnModoCompra)}
                disabled={busyThis}
                style={{
                  flex: 1,
                  minWidth: 140,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "14px",
                  fontSize: 13.5,
                  fontWeight: 600,
                  background: "var(--stamp)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 10,
                  cursor: busyThis ? "wait" : "pointer",
                  boxShadow: "0 2px 10px rgba(0,0,0,0.15)",
                }}
              >
                <Send size={16} /> Solicitar al proveedor
              </button>
              <button
                onClick={async () => {
                  await iniciarCompraPresencial(ordenEnModoCompra);
                }}
                disabled={busyThis}
                style={{
                  flex: 1,
                  minWidth: 140,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "14px",
                  fontSize: 13.5,
                  fontWeight: 600,
                  background: "var(--amber)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 10,
                  cursor: busyThis ? "wait" : "pointer",
                  boxShadow: "0 2px 10px rgba(0,0,0,0.15)",
                }}
              >
                <Store size={16} /> Iniciar compra presencial
              </button>
            </>
          )}
          {ordenEnModoCompra.estado === "Enviada a proveedor" && (
            <>
              <button
                onClick={() => descargarCSV(ordenEnModoCompra)}
                style={{
                  flex: 1,
                  minWidth: 140,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "14px",
                  fontSize: 13.5,
                  fontWeight: 600,
                  background: "var(--card)",
                  color: "var(--ink-soft)",
                  border: "1px solid var(--line)",
                  borderRadius: 10,
                  cursor: "pointer",
                }}
              >
                <Download size={16} /> Descargar CSV
              </button>
              <button
                onClick={async () => {
                  await updateOrdenCompra(ordenEnModoCompra.id, { estado: "Completada" });
                  setCompraFinalizadaInfo({
                    orden: { ...ordenEnModoCompra, estado: "Completada" },
                    total: totalOrden(ordenEnModoCompra),
                  });
                }}
                style={{
                  flex: 1,
                  minWidth: 140,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "14px",
                  fontSize: 13.5,
                  fontWeight: 600,
                  background: "var(--sage)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 10,
                  cursor: "pointer",
                  boxShadow: "0 2px 10px rgba(0,0,0,0.15)",
                }}
              >
                <Check size={16} /> Marcar como recibida
              </button>
            </>
          )}
          {ordenEnModoCompra.estado === "Compra presencial" && (() => {
            const listaCompleta = totalItems > 0 && compradosCount === totalItems;
            const nombreTarjeta = entidadModoCompra?.tarjetaAfiliado?.nombre || "tarjeta de afiliado";
            return (
              <button
                type="button"
                onClick={() => {
                  if (entidadModoCompra && tieneTarjetaModoCompra) {
                    setTarjetaModal({
                      entidadId: entidadModoCompra.docId,
                      initialMode: "ver",
                      checkoutOrden: ordenEnModoCompra,
                    });
                  } else {
                    solicitarFinalizarCompra(ordenEnModoCompra, true);
                  }
                }}
                disabled={busyThis}
                style={{
                  flex: 1,
                  minWidth: 180,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "14px 16px",
                  fontSize: 14,
                  fontWeight: 700,
                  background: listaCompleta
                    ? "var(--sage)"
                    : tieneTarjetaModoCompra
                    ? "var(--blue)"
                    : "var(--sage)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 12,
                  cursor: busyThis ? "wait" : "pointer",
                  boxShadow: listaCompleta
                    ? "0 6px 22px rgba(22, 163, 74, 0.35)"
                    : "0 4px 14px rgba(0,0,0,0.18)",
                  transition: "background-color 0.2s ease, box-shadow 0.2s ease",
                }}
              >
                {tieneTarjetaModoCompra ? <CreditCard size={17} /> : <Check size={17} />}
                <span>
                  {tieneTarjetaModoCompra
                    ? listaCompleta
                      ? `¡Lista completa! Pagar con ${nombreTarjeta}`
                      : `Pagar con ${nombreTarjeta}`
                    : listaCompleta
                    ? "¡Lista completa! Finalizar compra"
                    : "Finalizar compra"}
                </span>
              </button>
            );
          })()}
        </div>
        {renderModalPagoOrden()}
        {renderModalCompraFinalizada()}
        {renderModalTarjetaAfiliado()}
      </div>
    );
  }

  const ordenesVisibles = (ordenes || []).filter((o) => (verHistorial ? o.estado === "Completada" : o.estado !== "Completada"));

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
        <button
          onClick={() => {
            if (!showForm) resetForm();
            setShowForm((s) => !s);
          }}
          style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", fontSize: 13, fontWeight: 500, background: "var(--ink)", color: "var(--paper)", border: "none", borderRadius: 8, cursor: "pointer" }}
        >
          {showForm ? <X size={14} /> : <Plus size={14} />}
          {showForm ? "Cancelar" : "Nueva orden de compra"}
        </button>
      </div>

      {showForm && (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
          <div style={{ position: "relative", marginBottom: 8 }}>
            <Search size={13} style={{ position: "absolute", left: 10, top: 10, color: "var(--ink-soft)" }} />
            <input
              placeholder="Buscar producto en tu catálogo"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: "100%", padding: "8px 10px 8px 30px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>

          <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--line-soft)", borderRadius: 8, marginBottom: 8 }}>
            {filteredProducts.length === 0 ? (
              <div style={{ padding: 12, fontSize: 12, color: "var(--ink-soft)", textAlign: "center" }}>Sin productos que coincidan.</div>
            ) : (
              filteredProducts.map((p) => {
                const seleccionado = seleccion[p.id] != null;
                return (
                  <div
                    key={p.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "7px 10px",
                      borderBottom: "1px solid var(--line-soft)",
                      background: seleccionado ? "var(--sage-bg)" : "transparent",
                    }}
                  >
                    <input type="checkbox" checked={seleccionado} onChange={() => toggleSeleccion(p.id)} />
                    <span style={{ flex: 1, fontSize: 12.5, minWidth: 0 }}>{p.name}</span>
                    <span className="despensa-mono" style={{ fontSize: 11, color: "var(--ink-soft)", flexShrink: 0 }}>{formatMoney(p.price)}</span>
                    {seleccionado && (
                      <input
                        className="despensa-mono"
                        type="number"
                        min="1"
                        value={seleccion[p.id]}
                        onChange={(e) => cambiarCantidad(p.id, parseInt(e.target.value, 10) || 1)}
                        style={{ width: 50, padding: "4px 6px", border: "1px solid var(--line)", borderRadius: 6, fontSize: 12, flexShrink: 0 }}
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div style={{ marginBottom: 8 }}>
            <select
              value={proveedorId}
              onChange={(e) => setProveedorId(e.target.value)}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              <option value="">Proveedor (opcional, necesario para solicitar por CSV)</option>
              {entidades.map((e) => (
                <option key={e.docId} value={e.docId}>{e.name}</option>
              ))}
            </select>
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 8, marginBottom: 8 }}>
            <select
              value={categoriaGasto}
              onChange={(e) => setCategoriaGasto(e.target.value)}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              <option value="">Categoría de gasto (opcional)…</option>
              {(categoriasGasto || []).map((c) => (
                <option key={c.id} value={c.nombre}>{c.nombre}</option>
              ))}
            </select>
            <input
              type="date"
              value={fechaPlaneada}
              onChange={(e) => setFechaPlaneada(e.target.value)}
              title="Fecha en la que piensas hacer esta compra"
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
          {categoriaGasto && fechaPlaneada && (
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: -4, marginBottom: 8 }}>
              El total de esta orden se sumará automáticamente al Presupuesto mensual, en la quincena que corresponda a esa fecha.
            </div>
          )}

          <input
            placeholder="Notas (opcional)"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 10 }}
          />

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>
              {Object.keys(seleccion).length} producto(s) seleccionado(s)
            </span>
            <span className="despensa-mono" style={{ fontSize: 14, fontWeight: 600 }}>{formatMoney(totalSeleccionado)}</span>
          </div>

          <button
            onClick={crearOrden}
            disabled={saving}
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 16px", fontSize: 13, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: saving ? "not-allowed" : "pointer" }}
          >
            <ClipboardList size={14} /> {saving ? "Creando…" : "Crear orden"}
          </button>
          {formError && <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>{formError}</div>}
        </div>
      )}

      <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
        <button
          onClick={() => setVerHistorial(false)}
          style={{
            padding: "6px 14px",
            fontSize: 12.5,
            fontWeight: 600,
            background: !verHistorial ? "var(--ink)" : "var(--card)",
            color: !verHistorial ? "var(--paper)" : "var(--ink-soft)",
            border: "1px solid var(--line)",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          Activas
        </button>
        <button
          onClick={() => setVerHistorial(true)}
          style={{
            padding: "6px 14px",
            fontSize: 12.5,
            fontWeight: 600,
            background: verHistorial ? "var(--ink)" : "var(--card)",
            color: verHistorial ? "var(--paper)" : "var(--ink-soft)",
            border: "1px solid var(--line)",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          Historial
        </button>
      </div>

      {ordenesVisibles.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          {verHistorial ? "Todavía no tienes órdenes completadas." : "Todavía no has creado ninguna orden de compra."}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {ordenesVisibles.map((o) => {
            const estadoStyle = ESTADO_COLORES[o.estado] || ESTADO_COLORES.Borrador;
            const busyThis = busy === o.id;
            const entidadOrden = resolverEntidadOrden(o, entidades, products);
            const tieneTarjeta = tieneTarjetaAfiliado(entidadOrden);
            return (
              <div key={o.id} data-record-id={o.id} style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700 }}>{o.folio}</span>
                      <span
                        className="despensa-tab-font"
                        style={{ fontSize: 10.5, fontWeight: 600, padding: "1px 8px", borderRadius: 20, background: estadoStyle.bg, color: estadoStyle.color }}
                      >
                        {o.estado}
                      </span>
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
                              ? `Mostrar tarjeta ${entidadOrden.tarjetaAfiliado?.nombre || "de afiliado"}`
                              : `Asociar tarjeta de afiliado a ${entidadOrden.name}`
                          }
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "2px 8px",
                            fontSize: 10.5,
                            fontWeight: 600,
                            borderRadius: 20,
                            border: tieneTarjeta ? "none" : "1px solid var(--blue)",
                            background: tieneTarjeta ? "var(--blue)" : "var(--blue-bg)",
                            color: tieneTarjeta ? "#fff" : "var(--blue)",
                            cursor: "pointer",
                          }}
                        >
                          <CreditCard size={11} />
                          {tieneTarjeta
                            ? entidadOrden.tarjetaAfiliado?.nombre || "Tarjeta afiliado"
                            : "Asociar tarjeta"}
                        </button>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 3 }}>
                      {formatDateDisplay(o.fecha)} · {(o.items || []).length} producto(s) · {formatMoney(totalOrden(o))}
                      {o.proveedorNombre && <> · {o.proveedorNombre}</>}
                    </div>
                    {o.categoriaGasto && o.fechaPlaneada && (
                      <div style={{ marginTop: 4 }}>
                        <span
                          className="despensa-mono"
                          style={{ fontSize: 10.5, fontWeight: 600, padding: "1px 7px", borderRadius: 12, background: "var(--sage-bg)", color: "var(--sage)" }}
                        >
                          {o.categoriaGasto} · planeada para {formatDateDisplay(o.fechaPlaneada)}
                        </span>
                      </div>
                    )}
                  </div>
                  <button
                    onClick={async () => {
                      if (await confirm(`¿Eliminar la orden ${o.folio}?`)) deleteOrdenCompra(o.id);
                    }}
                    title="Eliminar orden"
                    style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 26, height: 26, background: "transparent", color: "var(--stamp)", border: "none", borderRadius: 6, cursor: "pointer", flexShrink: 0 }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8 }}>
                  {o.estado !== "Completada" && o.estado !== "Cancelada" && (
                    <button
                      onClick={() => setModoCompraId(o.id)}
                      style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "var(--sage)", background: "transparent", border: "none", cursor: "pointer", padding: 0, fontWeight: 600 }}
                    >
                      <ShoppingCart size={12} /> Abrir
                    </button>
                  )}
                  {o.estado !== "Completada" && o.estado !== "Cancelada" && (
                    <button
                      onClick={() => setEditandoId(editandoId === o.id ? null : o.id)}
                      style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: editandoId === o.id ? "var(--sage)" : "var(--ink-soft)", background: "transparent", border: "none", cursor: "pointer", padding: 0 }}
                    >
                      <Pencil size={12} /> {editandoId === o.id ? "Listo" : "Editar"}
                    </button>
                  )}
                </div>

                <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
                    {editandoId === o.id && (
                      <div style={{ marginBottom: 6 }}>
                        <select
                          value={o.proveedorId || ""}
                          onChange={(e) => cambiarProveedorOrden(o, e.target.value)}
                          style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12, background: "var(--card)" }}
                        >
                          <option value="">Sin proveedor asignado</option>
                          {entidades.map((e) => (
                            <option key={e.docId} value={e.docId}>{e.name}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    {editandoId === o.id && (
                      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 6, marginBottom: 6 }}>
                        <select
                          value={o.categoriaGasto || ""}
                          onChange={(e) => cambiarPlaneacionOrden(o, { categoriaGasto: e.target.value || null })}
                          style={{ padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12, background: "var(--card)" }}
                        >
                          <option value="">Sin categoría de gasto</option>
                          {(categoriasGasto || []).map((c) => (
                            <option key={c.id} value={c.nombre}>{c.nombre}</option>
                          ))}
                        </select>
                        <input
                          type="date"
                          value={o.fechaPlaneada || ""}
                          onChange={(e) => cambiarPlaneacionOrden(o, { fechaPlaneada: e.target.value || null })}
                          title="Fecha en la que piensas hacer esta compra"
                          style={{ padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12 }}
                        />
                      </div>
                    )}
                    {(o.items || []).length === 0 && (
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", padding: "6px 0" }}>Sin productos en esta orden.</div>
                    )}
                    {(o.items || []).map((it, idx) => {
                      const producto = it.productId ? (products || []).find((p) => p.id === it.productId) : null;
                      const entidadProducto =
                        resolverEntidadProducto(producto, entidades) ||
                        resolverEntidadProducto({ tienda: it.tienda, urlReferencia: it.enlace }, entidades);
                      const imgSrc = it.imagenUrl || producto?.imageUrl || "";
                      const esImgExterna = Boolean(it.imagenUrl);
                      const modoCompra = o.estado === "Compra presencial" && editandoId !== o.id;
                      const puedeBorrarItem = o.estado !== "Completada" && o.estado !== "Cancelada";
                      return (
                        <SwipeableRow
                          key={`${o.id}-${idx}-${it.productId || it.productName}`}
                          direction="right"
                          borderRadius={7}
                          background="transparent"
                          deleteLabel="Borrar"
                          disabled={!puedeBorrarItem}
                          onDelete={() => confirmarEliminarItemOrden(o, idx, it)}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              background: modoCompra && it.comprado ? "var(--sage-bg)" : "var(--paper)",
                              border: modoCompra && it.comprado ? "1px solid var(--sage)" : "1px solid transparent",
                              borderRadius: 7,
                              padding: modoCompra ? "8px 10px" : "6px 9px",
                            }}
                          >
                          {modoCompra && (
                            <div style={{ position: "relative", flexShrink: 0 }}>
                              <div
                                style={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: 6,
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
                                    fallback={<Package size={16} style={{ color: "var(--ink-soft)" }} />}
                                  />
                                ) : (
                                  <Package size={16} style={{ color: "var(--ink-soft)" }} />
                                )}
                              </div>
                              {entidadProducto && (
                                <EntidadLogoBadge
                                  entidad={entidadProducto}
                                  size={16}
                                  borderColor="var(--paper)"
                                  style={{ position: "absolute", right: -4, bottom: -4, zIndex: 2 }}
                                />
                              )}
                            </div>
                          )}
                          {!modoCompra && o.estado === "Compra presencial" && (
                            <input type="checkbox" checked={!!it.comprado} onChange={() => toggleCompradoItem(o, idx)} />
                          )}
                          {!modoCompra && entidadProducto && (
                            <EntidadLogoBadge
                              entidad={entidadProducto}
                              size={18}
                              borderColor="var(--paper)"
                            />
                          )}
                          <span style={{ flex: 1, fontSize: 12, minWidth: 0, textDecoration: it.comprado ? "line-through" : "none", color: it.comprado ? "var(--ink-soft)" : "var(--ink)" }}>
                            {it.productName}
                          </span>
                          {editandoId === o.id ? (
                            <input
                              className="despensa-mono"
                              type="number"
                              min="1"
                              value={it.cantidad}
                              onChange={(e) => cambiarCantidadItem(o, idx, e.target.value)}
                              style={{ width: 48, padding: "3px 5px", border: "1px solid var(--line)", borderRadius: 6, fontSize: 11, flexShrink: 0 }}
                            />
                          ) : (
                            <span className="despensa-mono" style={{ fontSize: 11, color: "var(--ink-soft)", flexShrink: 0 }}>x{it.cantidad}</span>
                          )}
                          {it.precioUnitario != null && (
                            <span className="despensa-mono" style={{ fontSize: 11, fontWeight: 600, flexShrink: 0 }}>
                              {formatMoney(it.precioUnitario * it.cantidad)}
                            </span>
                          )}
                          {editandoId === o.id && (
                            <button
                              onClick={() => confirmarEliminarItemOrden(o, idx, it)}
                              title="Quitar de la orden"
                              style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 20, height: 20, background: "transparent", color: "var(--stamp)", border: "none", cursor: "pointer", flexShrink: 0 }}
                            >
                              <X size={12} />
                            </button>
                          )}
                          {modoCompra && (
                            <button
                              onClick={() => toggleCompradoItem(o, idx)}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                width: 30,
                                height: 30,
                                borderRadius: "50%",
                                flexShrink: 0,
                                border: it.comprado ? "none" : "2px solid var(--line)",
                                background: it.comprado ? "var(--sage)" : "transparent",
                                color: "#fff",
                                cursor: "pointer",
                              }}
                            >
                              {it.comprado && <Check size={18} />}
                            </button>
                          )}
                          </div>
                        </SwipeableRow>
                      );
                    })}

                    {editandoId === o.id && (
                      <div style={{ marginTop: 6, position: "relative" }}>
                        <Search size={12} style={{ position: "absolute", left: 9, top: 9, color: "var(--ink-soft)" }} />
                        <input
                          placeholder="Buscar producto para agregar…"
                          value={buscarAgregar}
                          onChange={(e) => setBuscarAgregar(e.target.value)}
                          style={{ width: "100%", padding: "7px 9px 7px 28px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12 }}
                        />
                        {buscarAgregar.trim() && (
                          <div style={{ marginTop: 4, maxHeight: 160, overflowY: "auto", border: "1px solid var(--line-soft)", borderRadius: 7 }}>
                            {products
                              .filter((p) => p.name.toLowerCase().includes(buscarAgregar.trim().toLowerCase()))
                              .filter((p) => !(o.items || []).some((it) => it.productId === p.id))
                              .slice(0, 8)
                              .map((p) => (
                                <button
                                  key={p.id}
                                  onClick={() => agregarProductoAOrden(o, p)}
                                  style={{
                                    display: "flex",
                                    width: "100%",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                    padding: "6px 9px",
                                    background: "var(--card)",
                                    border: "none",
                                    borderBottom: "1px solid var(--line-soft)",
                                    fontSize: 12,
                                    cursor: "pointer",
                                    textAlign: "left",
                                  }}
                                >
                                  <span>{p.name}</span>
                                  <Plus size={12} style={{ color: "var(--sage)", flexShrink: 0 }} />
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                {o.estado === "Borrador" && (
                  <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                    <button
                      onClick={() => solicitarAProveedor(o)}
                      disabled={busyThis}
                      style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 12px", fontSize: 12, fontWeight: 500, background: "var(--stamp)", color: "#fff", border: "none", borderRadius: 7, cursor: "pointer" }}
                    >
                      <Send size={12} /> Solicitar al proveedor (CSV)
                    </button>
                    <button
                      onClick={() => iniciarCompraPresencial(o)}
                      disabled={busyThis}
                      style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 12px", fontSize: 12, fontWeight: 700, background: "var(--amber)", color: "#18181b", border: "none", borderRadius: 7, cursor: "pointer" }}
                    >
                      <Store size={12} /> Iniciar compra presencial
                    </button>
                  </div>
                )}

                {o.estado === "Enviada a proveedor" && (
                  <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                    <button
                      onClick={() => descargarCSV(o)}
                      style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 12px", fontSize: 12, fontWeight: 500, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 7, cursor: "pointer" }}
                    >
                      <Download size={12} /> Descargar CSV de nuevo
                    </button>
                    <button
                      onClick={async () => {
                        await updateOrdenCompra(o.id, { estado: "Completada" });
                        setCompraFinalizadaInfo({
                          orden: { ...o, estado: "Completada" },
                          total: totalOrden(o),
                        });
                      }}
                      style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 12px", fontSize: 12, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 7, cursor: "pointer" }}
                    >
                      <Check size={12} /> Marcar como recibida
                    </button>
                  </div>
                )}

                {o.estado === "Compra presencial" && (
                  <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                    <button
                      onClick={() => setModoCompraId(o.id)}
                      style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 12px", fontSize: 12, fontWeight: 700, background: "var(--amber)", color: "#18181b", border: "none", borderRadius: 7, cursor: "pointer" }}
                    >
                      <ShoppingCart size={12} /> Continuar comprando
                    </button>
                    <button
                      onClick={() => solicitarFinalizarCompra(o, false)}
                      disabled={busyThis}
                      style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 12px", fontSize: 12, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 7, cursor: "pointer" }}
                    >
                      <Check size={12} /> {busyThis ? "Finalizando…" : "Finalizar compra presencial"}
                    </button>
                    <button
                      onClick={() => cancelarCompraPresencial(o)}
                      disabled={busyThis}
                      title="Vuelve a Borrador para hacerla después"
                      style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 12px", fontSize: 12, fontWeight: 500, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 7, cursor: "pointer" }}
                    >
                      <X size={12} /> Cancelar (para después)
                    </button>
                  </div>
                )}

                {o.estado === "Completada" && (
                  <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                    {onEscanearFactura && (
                      <button
                        type="button"
                        onClick={() => onEscanearFactura(o)}
                        style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 12px", fontSize: 12, fontWeight: 600, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 7, cursor: "pointer" }}
                      >
                        <Camera size={12} /> Escanear factura
                      </button>
                    )}
                    <button
                      onClick={() => revertirCompletada(o)}
                      disabled={busyThis}
                      title="Deshace el gasto y el historial registrados"
                      style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 12px", fontSize: 12, fontWeight: 500, background: "var(--card)", color: "var(--stamp)", border: "1px solid var(--line)", borderRadius: 7, cursor: "pointer" }}
                    >
                      <RotateCcw size={12} /> {busyThis ? "Revirtiendo…" : "Revertir compra"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {renderModalPagoOrden()}
      {renderModalCompraFinalizada()}
      {renderModalTarjetaAfiliado()}
    </div>
  );
}
