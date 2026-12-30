import { clasificarFecha, periodoActualConfigurado } from "./quincenaConfig";
import { resolverEntidadOrden } from "./tarjetaAfiliado";

export const CATEGORIA_ORDEN_SUPERMERCADO = "Compra de Supermercado";

function compararPeriodosOrden(a, b) {
  if (!a || !b) return 0;
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  const qa = parseInt(String(a.quincena || "Q1").replace("Q", ""), 10) || 1;
  const qb = parseInt(String(b.quincena || "Q1").replace("Q", ""), 10) || 1;
  return qa - qb;
}

export function esOrdenCompraActiva(orden) {
  if (!orden) return false;
  if (orden.estado === "Completada" || orden.estado === "Cancelada") return false;
  return Array.isArray(orden.items) && orden.items.length > 0;
}

export function esOrdenCompraVisibleEnPresupuesto(orden) {
  if (!orden) return false;
  if (orden.estado === "Cancelada") return false;
  if (!Array.isArray(orden.items) || orden.items.length === 0) return false;
  if (orden.estado === "Completada") {
    return Boolean(orden.movimientoId || orden.fechaCompletada || orden.fechaPlaneada);
  }
  return true;
}

export function totalEstimadoOrdenCompra(orden, products = []) {
  if (!orden || !Array.isArray(orden.items) || orden.items.length === 0) return 0;
  const prodMap = new Map();
  if (Array.isArray(products)) {
    for (const p of products) {
      if (p?.id) prodMap.set(p.id, p);
    }
  }
  let total = 0;
  for (const it of orden.items) {
    if (!it) continue;
    const qty = Number(it.cantidad) > 0 ? Number(it.cantidad) : 1;
    let unit = Number(it.precioUnitario);
    if (!(unit > 0) && it.productId) {
      const prod = prodMap.get(it.productId);
      const precioProd = Number(prod?.precio ?? prod?.price ?? prod?.ultimoPrecio ?? 0);
      if (precioProd > 0) unit = precioProd;
    }
    if (Number.isFinite(unit) && unit > 0) {
      total += unit * qty;
    }
  }
  return Math.round(total * 100) / 100;
}

/**
 * Asocia cada orden de compra al presupuesto (quincena) que esté más próximo:
 * - Si está activa y tiene fechaPlaneada en el futuro, cae en esa quincena.
 * - Si está activa y no tiene fechaPlaneada (o su fechaPlaneada ya pasó), cae
 *   en la quincena activa actual (el presupuesto más próximo).
 * - Si ya fue completada, se ubica en la quincena en que se completó o planeó.
 */
export function periodoProximoOrdenCompra(orden, diasCobro = [15, 30]) {
  if (!orden) return null;
  const actual = periodoActualConfigurado(diasCobro);

  if (orden.estado === "Completada") {
    const fechaRef = String(orden.fechaCompletada || orden.fechaPlaneada || orden.fecha || "").slice(0, 10);
    if (fechaRef) {
      const p = clasificarFecha(fechaRef, diasCobro);
      if (p) return p;
    }
    return actual;
  }

  const fechaPlan = String(orden.fechaPlaneada || "").slice(0, 10);
  if (fechaPlan && /^\d{4}-\d{2}-\d{2}$/.test(fechaPlan)) {
    const pPlan = clasificarFecha(fechaPlan, diasCobro);
    if (pPlan) {
      if (actual && compararPeriodosOrden(pPlan, actual) < 0) {
        return actual;
      }
      return pPlan;
    }
  }

  return actual;
}

/**
 * Resuelve la tienda/entidad (con soporte de logo, ej. Bravo) para una orden de compra,
 * consultando primero el proveedor asignado y luego infiriéndolo desde los productos.
 */
export function resolverTiendaOrdenCompra(orden, entidades = [], products = []) {
  if (!orden) {
    return { entidad: { name: "Supermercado" }, entidadId: null, entidadName: "Supermercado" };
  }

  const ent = resolverEntidadOrden(orden, entidades, products);
  if (ent && (ent.name || ent.nombre)) {
    const name = String(ent.name || ent.nombre).trim();
    return {
      entidad: { ...ent, name },
      entidadId: ent.docId || ent.id || orden.proveedorId || null,
      entidadName: name,
    };
  }

  const provNombre = String(orden.proveedorNombre || "").trim();
  if (provNombre) {
    return {
      entidad: { name: provNombre, type: "Supermercado" },
      entidadId: orden.proveedorId || null,
      entidadName: provNombre,
    };
  }

  // Respaldo: inferir tienda desde los productos aunque aún no exista documento en entidades
  const items = Array.isArray(orden.items) ? orden.items : [];
  const prodMap = new Map();
  if (Array.isArray(products)) {
    for (const p of products) {
      if (p?.id) prodMap.set(p.id, p);
    }
  }
  const conteo = new Map();
  for (const it of items) {
    const prod = it?.productId ? prodMap.get(it.productId) : null;
    let candidato = String(prod?.entidadName || prod?.tienda || it?.tienda || "").trim();
    if (!candidato) {
      const url = String(prod?.urlReferencia || it?.enlace || "").toLowerCase();
      if (url.includes("superbravo") || url.includes("bravova")) {
        candidato = "Supermercados Bravo";
      }
    }
    if (candidato) {
      const key = candidato.toLowerCase();
      const prev = conteo.get(key);
      conteo.set(key, { name: candidato, count: (prev?.count || 0) + 1 });
    }
  }
  if (conteo.size > 0) {
    const top = Array.from(conteo.values()).sort((a, b) => b.count - a.count)[0];
    return {
      entidad: { name: top.name, type: "Supermercado" },
      entidadId: null,
      entidadName: top.name,
    };
  }

  return {
    entidad: { name: "Supermercado", type: "Supermercado" },
    entidadId: null,
    entidadName: "Supermercado",
  };
}
