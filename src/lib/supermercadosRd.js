// Utilidades de consulta de precios RD
export const PRODUCTOS_BRAVO_REGULARES = [];

export const CATEGORIAS_BRAVO = [
  "Todos",
  "Despensa",
  "Carnes y Embutidos",
  "Bebidas",
  "Lácteos y Huevos",
  "Limpieza y Hogar",
  "Frutas y Vegetales",
  "Panadería y Repostería",
  "Cuidado Personal",
  "Snacks y Dulces",
  "Congelados",
];

// Mapa de búsqueda rápida por nombre normalizado
const mapaNormalizado = new Map();
PRODUCTOS_BRAVO_REGULARES.forEach((p) => {
  if (p?.nombre) {
    const clave = normalizarTexto(p.nombre);
    mapaNormalizado.set(clave, p);
  }
});

export function normalizarTexto(str) {
  if (!str) return "";
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Formatea un monto en Pesos Dominicanos (DOP).
 */
export function formatearPrecioRD(monto) {
  const n = Number(monto);
  if (!Number.isFinite(n) || n <= 0) return "RD$ 0.00";
  return `RD$ ${n.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Busca el precio oficial y detalles de un producto en el catálogo de Bravo / supermercadosrd.com.
 */
export function buscarPrecioParaProducto(nombreProducto) {
  if (!nombreProducto) return null;
  const pNorm = normalizarTexto(nombreProducto);

  if (mapaNormalizado.has(pNorm)) {
    const item = mapaNormalizado.get(pNorm);
    return {
      precio: item.precio || 0,
      unidad: item.unidad || "unidad",
      moneda: item.moneda || "DOP",
      imagenUrl: item.imagenUrl || null,
      nombre: item.nombre,
      categoria: item.categoria,
    };
  }

  const palabras = pNorm.split(" ").filter((w) => w.length > 2);
  const localMatch = PRODUCTOS_BRAVO_REGULARES.find((p) => {
    const itemNorm = normalizarTexto(p.nombre);
    return palabras.every((w) => itemNorm.includes(w));
  });

  if (localMatch) {
    return {
      precio: localMatch.precio || 0,
      unidad: localMatch.unidad || "unidad",
      moneda: localMatch.moneda || "DOP",
      imagenUrl: localMatch.imagenUrl || null,
      nombre: localMatch.nombre,
      categoria: localMatch.categoria,
    };
  }

  return null;
}

/**
 * Busca productos de Bravo / supermercadosrd.com por texto con sus precios oficiales e imágenes.
 * Combina el catálogo verificado local con la búsqueda en vivo si hay conexión.
 */
export async function buscarProductosSupermercadosRd(termino) {
  if (!termino || typeof termino !== "string") return [];
  const termNorm = normalizarTexto(termino);
  if (!termNorm) return [];

  // 1. Coincidencias en el catálogo local verificado de Bravo
  const palabras = termNorm.split(" ").filter((w) => w.length > 1);
  const coincidenciasLocales = PRODUCTOS_BRAVO_REGULARES.filter((p) => {
    const pNorm = normalizarTexto(p.nombre);
    return palabras.every((w) => pNorm.includes(w));
  });

  // 2. Consulta en vivo al endpoint proxy de supermercadosrd.com
  let enVivo = [];
  try {
    const res = await fetch(`/api/supermercados/buscar?q=${encodeURIComponent(termino)}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.productos)) {
        enVivo = data.productos;
      }
    }
  } catch (err) {
    console.debug("Búsqueda en vivo no disponible, usando catálogo local:", err);
  }

  // Unifica resultados sin duplicados de imagen o nombre, asegurando precios
  const vistos = new Set();
  const unificados = [];

  for (const item of [...coincidenciasLocales, ...enVivo]) {
    const clave = normalizarTexto(item.nombre);
    if (!vistos.has(clave) && (item.imagenUrl || item.precio)) {
      vistos.add(clave);

      // Si el item en vivo no traía precio o categoría, intenta completarlo desde el catálogo verificado
      let precioFinal = Number(item.precio) || 0;
      let unidadFinal = item.unidad || "unidad";
      let categoriaFinal = item.categoria || "Despensa";

      if (precioFinal <= 0) {
        const info = buscarPrecioParaProducto(item.nombre);
        if (info?.precio) {
          precioFinal = info.precio;
          unidadFinal = info.unidad || unidadFinal;
          categoriaFinal = info.categoria || categoriaFinal;
        }
      }

      unificados.push({
        ...item,
        precio: precioFinal,
        unidad: unidadFinal,
        categoria: categoriaFinal,
        moneda: item.moneda || "DOP",
      });
    }
  }

  return unificados;
}

/**
 * Encuentra automáticamente la mejor imagen de producto en supermercadosrd.com / Bravo.
 */
export async function buscarImagenParaProducto(nombreProducto) {
  if (!nombreProducto) return null;
  const pNorm = normalizarTexto(nombreProducto);

  // Coincidencia exacta local
  if (mapaNormalizado.has(pNorm)) {
    return mapaNormalizado.get(pNorm).imagenUrl;
  }

  // Búsqueda aproximada local
  const palabras = pNorm.split(" ").filter((w) => w.length > 2);
  const localMatch = PRODUCTOS_BRAVO_REGULARES.find((p) => {
    const itemNorm = normalizarTexto(p.nombre);
    return palabras.every((w) => itemNorm.includes(w));
  });
  if (localMatch?.imagenUrl) {
    return localMatch.imagenUrl;
  }

  // Búsqueda en vivo en supermercadosrd.com / Bravo / Sirena
  try {
    const res = await fetch(`/api/supermercados/buscar?q=${encodeURIComponent(nombreProducto)}`);
    if (res.ok) {
      const data = await res.json();
      const primero = data?.productos?.[0];
      if (primero?.imagenUrl) {
        return primero.imagenUrl;
      }
    }
  } catch (_) {}

  return null;
}

export const BRAVO_SYNC_INTERVAL_DAYS = 7;
export const BRAVO_SYNC_INTERVAL_MS = BRAVO_SYNC_INTERVAL_DAYS * 24 * 60 * 60 * 1000;

/**
 * Obtiene el catálogo paginado de Supermercados Bravo con precios oficiales en RD$.
 */
export async function obtenerCatalogoBravo({ q = "", categoria = "Todas", page = 1, limit = 24, refresh = false } = {}) {
  const params = new URLSearchParams({
    q: String(q || ""),
    categoria: String(categoria || "Todas"),
    page: String(page),
    limit: String(limit),
  });
  if (refresh) params.set("refresh", "1");
  const res = await fetch(`/api/supermercados/catalogo-bravo?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`No se pudo cargar el catálogo de Bravo (${res.status})`);
  }
  return res.json();
}

/**
 * Sincroniza los precios oficiales de Supermercados Bravo y detecta cambios para los productos del usuario.
 */
export async function sincronizarCatalogoBravo({ productosUsuario = [] } = {}) {
  const payload = (Array.isArray(productosUsuario) ? productosUsuario : []).map((p) => ({
    id: p.id,
    name: p.name,
    price: Number(p.price) || 0,
    tienda: p.tienda || "",
    urlReferencia: p.urlReferencia || "",
  }));

  const res = await fetch("/api/supermercados/bravo/sincronizar-precios", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productosUsuario: payload }),
  });

  if (!res.ok) {
    throw new Error(`No se pudo sincronizar precios de Bravo (${res.status})`);
  }
  return res.json();
}

/**
 * Envía una notificación nativa del navegador / PWA cuando el catálogo Bravo se actualiza.
 */
export async function dispararNotificacionNavegadorBravo({ titulo, cuerpo, tag = "bravo-weekly-sync" } = {}) {
  if (typeof window === "undefined" || typeof Notification === "undefined") return false;
  if (Notification.permission !== "granted") return false;

  const title = titulo || "Catálogo de Supermercados Bravo actualizado";
  const body = cuerpo || "Se revisaron los precios semanales del catálogo Bravo.";
  const options = {
    body,
    icon: "./icon.svg",
    badge: "./icon.svg",
    tag,
    renotify: true,
    data: { url: "/?tab=catalogo" },
  };

  try {
    if ("serviceWorker" in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);
      if (reg && typeof reg.showNotification === "function") {
        await reg.showNotification(title, options);
        return true;
      }
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

/**
 * Envía un resumen por correo de la actualización semanal de precios de Bravo.
 */
export async function enviarCorreoActualizacionBravo({ to, resultadoSync } = {}) {
  if (!to || !resultadoSync) return null;
  const cambios = Array.isArray(resultadoSync.actualizacionesUsuario) ? resultadoSync.actualizacionesUsuario : [];
  const fechaAct = new Date(resultadoSync.ultimaActualizacionMs || Date.now()).toLocaleDateString("es-DO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const fechaProx = new Date(resultadoSync.proximaActualizacionMs || (Date.now() + BRAVO_SYNC_INTERVAL_MS)).toLocaleDateString("es-DO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  const escapeHtml = (s) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const filasHtml = cambios
    .slice(0, 25)
    .map(
      (c) =>
        `<tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;">${escapeHtml(c.nombre)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;text-align:right;">${escapeHtml(formatearPrecioRD(c.precioAnterior))}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:700;color:#15803d;">${escapeHtml(formatearPrecioRD(c.precioNuevo))}</td>
        </tr>`
    )
    .join("");

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#1f2937;">
      <h2 style="color:#15803d;margin-bottom:6px;">Actualización semanal de precios · Supermercados Bravo</h2>
      <p style="font-size:14px;color:#4b5563;margin-top:0;">
        Fecha de revisión: <strong>${escapeHtml(fechaAct)}</strong> · Catálogo revisado: <strong>${Number(resultadoSync.totalCatalogo || 0)} productos</strong>
      </p>
      ${
        cambios.length > 0
          ? `<p style="font-size:14px;">Se actualizaron <strong>${cambios.length}</strong> producto(s) de tu catálogo con los precios vigentes de Bravo:</p>
             <table style="width:100%;border-collapse:collapse;font-size:13px;margin:12px 0;">
               <thead>
                 <tr style="background:#f3f4f6;">
                   <th style="padding:8px 10px;text-align:left;">Producto</th>
                   <th style="padding:8px 10px;text-align:right;">Antes</th>
                   <th style="padding:8px 10px;text-align:right;">Ahora (Bravo)</th>
                 </tr>
               </thead>
               <tbody>${filasHtml}</tbody>
             </table>`
          : `<p style="font-size:14px;">Todos tus productos coincidentes con Bravo (${Number(resultadoSync.coincidenciasUsuario || 0)}) mantienen sus precios al día sin cambios esta semana.</p>`
      }
      <p style="font-size:12px;color:#6b7280;margin-top:16px;">
        Próxima actualización semanal programada: <strong>${escapeHtml(fechaProx)}</strong>.
      </p>
    </div>
  `;

  try {
    const res = await fetch("/api/notificaciones/enviar-reporte", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to,
        subject:
          cambios.length > 0
            ? `Catálogo Bravo actualizado: ${cambios.length} cambio(s) de precio`
            : `Catálogo Bravo revisado (${resultadoSync.totalCatalogo || 0} productos al día)`,
        htmlBody,
      }),
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

/**
 * Resuelve en lote URLs de imágenes reales para una lista de nombres de productos.
 */
export async function resolverImagenesProductos(nombres = []) {
  if (!Array.isArray(nombres) || nombres.length === 0) return {};
  try {
    const res = await fetch("/api/supermercados/resolver-imagenes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombres }),
    });
    if (!res.ok) return {};
    const data = await res.json();
    return data?.imagenes || {};
  } catch {
    return {};
  }
}
