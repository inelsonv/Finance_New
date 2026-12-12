// Utilidades de consulta de precios y catálogo de Supermercados Bravo (con respaldo directo sin backend)
export const PRODUCTOS_BRAVO_REGULARES = [];

export const CATEGORIAS_BRAVO = [
  "Todos",
  "Alimentos",
  "Bebidas",
  "Limpieza",
  "Higiene personal",
  "Otros",
];

export const BRAVO_SYNC_INTERVAL_DAYS = 7;
export const BRAVO_SYNC_INTERVAL_MS = BRAVO_SYNC_INTERVAL_DAYS * 24 * 60 * 60 * 1000;

const BRAVO_WP_URL = "https://www.superbravo.com.do/wp-json/wp/v2/pages/51514?_fields=content";
const BRAVO_SOURCE_URL = "https://superbravo.com.do/productosalcosto/";
const BRAVO_DIRECT_CACHE_KEY = "sf_bravo_direct_catalog_v1";
const BRAVO_DIRECT_TTL_MS = 6 * 60 * 60 * 1000;

let directCatalogMemory = { items: [], fetchedAt: 0 };
const directImageCache = new Map();

export function normalizarTexto(str) {
  if (!str) return "";
  return String(str)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatearNombreBravo(raw) {
  const tokensUnit = new Set(["ml", "gr", "oz", "lb", "lbs", "kg", "lt", "lts", "l", "g", "cc"]);
  const tokensLower = new Set(["de", "del", "la", "las", "el", "los", "con", "sin", "en", "y", "para", "al", "a"]);
  return String(raw || "")
    .trim()
    .split(/\s+/)
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && tokensLower.has(lower)) return lower;
      if (/^\d+(?:[.,/]\d+)?(?:ml|gr|oz|lb|lbs|kg|lt|lts|l|g)$/i.test(lower)) return lower;
      if (tokensUnit.has(lower) && idx > 0) return lower;
      if (lower === "fda" || lower === "uht") return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function inferirCategoriaBravo(nombre) {
  const n = normalizarTexto(nombre);
  if (/(jabon|shampoo|champu|desodorante|pasta dental|cepillo dental|papel higien|toalla sanit|crema corp|protector solar|rasuradora|afeitar|enjuague bucal|colonia|talco|panal|toallita|higiene|gel bano|acondicionador|locion|labial|algodon)/.test(n)) {
    return "Higiene personal";
  }
  if (/(cloro|detergente|suavizante|desinfectante|lavaplatos|limpiador|escoba|suape|trapeador|bolsa basura|servilleta|papel toalla|esponja|insecticida|ambientador|aromatizante|mistolin|ariel|ace |fabuloso|limp|blanqueador|brillo|quitamancha)/.test(n)) {
    return "Limpieza";
  }
  if (/(agua |refresco|jugo|nectar|soda|cerveza|vino|ron |whisky|te |cafe |malt|energiz|hidratante|gaseosa|coca|pepsi|sprite|fanta|presidente|leche |yogurt|yogur|bebida|batido|chocomilk|frutop|tang|clight|country club|red rock|kist)/.test(n)) {
    return "Bebidas";
  }
  if (/(pollo|res|cerdo|carne|jamon|salchicha|salami|chuleta|pescado|atun|sardina|huevo|arroz|habichuela|aceite|pan |queso|mantequilla|margarina|azucar|sal |harina|pasta|spaghetti|espagueti|salsa|ketchup|mayonesa|vinagre|galleta|cereal|avena|fruta|manzana|guineo|platano|yuca|papa|cebolla|ajo|tomate|chocolate|pudin|casabe|dulce|helado|pizza|hamburguesa|nugget|palomitas|albondiga|maiz|guisante|lenteja|garbanzo|frijol|tortilla|tostada|empanada|croqueta|lasagna|ravioli|fideo|macarron|penne|codito|aceituna|pepinillo|mostaza|adobo|sazon|caldo|sopita|sopa|mermelada|miel|nutella|mani|almendra|nuez|pasa|granola|postre|bizcocho|torta|gelatina|flan|caramelo|gomita|cocoa|levadura|maicena|tocino|bacon|chorizo|longaniza|mortadela|pavo|lomo|filete|pechuga|muslo|alitas|camaron|salmon|bacalao|tilapia|marisco|chicharron|yautia|name|batata|auyama|zanahoria|lechuga|repollo|brocoli|coliflor|pepino|berenjena|aji|pimiento|limon|naranja|pina|chinola|fresa|uva|pera|melon|sandia|mango|papaya|lechosa|aguacate|coco|toston|doritos|lays|platanito|palomita|mozzarella|cheddar|gouda|provolone|evaporada|condensada|crema|nata|corn flakes|zucarita|oreo|chips|snack)/.test(n)) {
    return "Alimentos";
  }
  return "Otros";
}

function inferirUnidadBravo(nombre) {
  const n = normalizarTexto(nombre);
  if (/\b\d*\s*(kg|kilo)\b/.test(n)) return "kg";
  if (/\b\d*\s*(gr|g)\b/.test(n)) return "g";
  if (/\b\d*\s*(lt|lts|l|gal|galon)\b/.test(n)) return "l";
  if (/\b\d*\s*ml\b/.test(n)) return "ml";
  if (/\b(pack|paq|funda|bolsa|combi)\b/.test(n)) return "paquete";
  if (/\brollo\b/.test(n)) return "rollo";
  return "unidad";
}

function limpiarQueryParaImagen(nombre) {
  return String(nombre || "")
    .toLowerCase()
    .replace(/\b\d+(?:[.,/]\d+)?\s*(?:ml|gr|oz|lb|lbs|kg|lt|lts|l|g|cc|und|un|pack)?\b/gi, " ")
    .replace(/\b(bravo|pia|fda|cong|pack|combi|und|un|lb|lbs|oz|lt|lts|ml|gr|kg|gal|bot|lat|cja|paq|funda|bolsa|reg|familiar|super|extra)\b/gi, " ")
    .replace(/[^a-záéíóúñ\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseBravoWpHtml(rawHtml) {
  const lines = String(rawHtml || "")
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>|<\/tr>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .split("\n")
    .map((s) => s.replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const items = [];
  const vistos = new Set();
  for (let i = 0; i < lines.length - 1; i++) {
    const rawName = lines[i];
    const nextLine = lines[i + 1];
    const pm = nextLine.match(/^\$\s*([\d.,]+)$/);
    if (pm && !rawName.startsWith("[vc_") && !rawName.startsWith("$") && rawName.length >= 2) {
      const price = parseFloat(pm[1].replace(/\./g, "").replace(",", "."));
      const clave = normalizarTexto(rawName);
      if (Number.isFinite(price) && price > 0 && clave && !vistos.has(clave)) {
        vistos.add(clave);
        items.push({
          id: `bravo-${items.length + 1}`,
          nombre: formatearNombreBravo(rawName),
          nombreOriginal: rawName,
          precio: price,
          moneda: "DOP",
          unidad: inferirUnidadBravo(rawName),
          categoria: inferirCategoriaBravo(rawName),
          tienda: "Supermercados Bravo",
          fuente: BRAVO_SOURCE_URL,
          imagenUrl: null,
        });
      }
      i++;
    }
  }
  return items;
}

async function obtenerCatalogoBravoDirecto({ refresh = false } = {}) {
  const now = Date.now();
  if (!refresh && directCatalogMemory.items.length > 0 && now - directCatalogMemory.fetchedAt < BRAVO_DIRECT_TTL_MS) {
    return directCatalogMemory;
  }

  let localList = [];
  try {
    const mod = await import("../data/bravoProductos.json");
    localList = Array.isArray(mod?.default) ? mod.default : Array.isArray(mod) ? mod : [];
    for (const p of localList) {
      if (p?.imagenUrl) {
        const k1 = normalizarTexto(p.nombre);
        const k2 = normalizarTexto(p.nombreOriginal || "");
        if (k1 && !directImageCache.has(k1)) directImageCache.set(k1, p.imagenUrl);
        if (k2 && !directImageCache.has(k2)) directImageCache.set(k2, p.imagenUrl);
      }
    }
  } catch {}

  if (!refresh && typeof localStorage !== "undefined") {
    try {
      const cachedRaw = localStorage.getItem(BRAVO_DIRECT_CACHE_KEY);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (Array.isArray(parsed?.items) && parsed.items.length > 0 && now - (parsed.fetchedAt || 0) < BRAVO_DIRECT_TTL_MS) {
          directCatalogMemory = {
            fetchedAt: parsed.fetchedAt,
            items: parsed.items.map((it) => ({
              ...it,
              imagenUrl: it.imagenUrl || directImageCache.get(normalizarTexto(it.nombre)) || null,
            })),
          };
          return directCatalogMemory;
        }
      }
    } catch {}
  }

  // 1. Intenta descargar directo desde el sitio oficial de Supermercados Bravo (permite CORS)
  try {
    const res = await fetch(BRAVO_WP_URL, { headers: { Accept: "application/json" } });
    if (res.ok) {
      const data = await res.json();
      const rawItems = parseBravoWpHtml(data?.content?.rendered || "");
      const items = rawItems.map((it) => ({
        ...it,
        imagenUrl: directImageCache.get(normalizarTexto(it.nombre)) || directImageCache.get(normalizarTexto(it.nombreOriginal || "")) || null,
      }));
      if (items.length > 0) {
        directCatalogMemory = { items, fetchedAt: now };
        if (typeof localStorage !== "undefined") {
          try {
            localStorage.setItem(BRAVO_DIRECT_CACHE_KEY, JSON.stringify(directCatalogMemory));
          } catch {}
        }
        return directCatalogMemory;
      }
    }
  } catch {}

  // 2. Respaldo incluido con los 1,038 productos reales de Supermercados Bravo
  if (localList.length > 0) {
    directCatalogMemory = { items: localList, fetchedAt: now };
    return directCatalogMemory;
  }

  return directCatalogMemory;
}

async function resolverImagenDirectaBrowser(nombre) {
  const key = normalizarTexto(nombre);
  if (!key) return null;
  if (directImageCache.has(key)) return directImageCache.get(key) || null;

  const limpio = limpiarQueryParaImagen(nombre);
  const words = limpio.split(" ").filter((w) => w.length > 2);
  const queries = [...new Set([limpio, words.slice(0, 2).join(" "), words[0]].filter((q) => q && q.length >= 2))];

  for (const q of queries.slice(0, 2)) {
    try {
      const r = await fetch(
        `https://world.openfoodfacts.net/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=5`
      );
      if (r.ok) {
        const d = await r.json();
        const found = (d?.products || []).find((p) => p?.image_front_small_url || p?.image_front_url || p?.image_url);
        const img = found?.image_front_small_url || found?.image_front_url || found?.image_url;
        if (img) {
          directImageCache.set(key, img);
          return img;
        }
      }
    } catch {}
  }

  if (queries[0]) {
    try {
      const wRes = await fetch(
        `https://es.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(queries[0])}&gsrlimit=1&prop=pageimages&pithumbsize=500&format=json&origin=*`
      );
      if (wRes.ok) {
        const wData = await wRes.json();
        const pages = wData?.query?.pages;
        if (pages) {
          const first = Object.values(pages)[0];
          const src = first?.thumbnail?.source;
          if (src) {
            directImageCache.set(key, src);
            return src;
          }
        }
      }
    } catch {}
  }

  directImageCache.set(key, null);
  return null;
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
 * Busca el precio oficial y detalles de un producto en el catálogo local de Bravo.
 */
export function buscarPrecioParaProducto(nombreProducto) {
  if (!nombreProducto || directCatalogMemory.items.length === 0) return null;
  const pNorm = normalizarTexto(nombreProducto);
  const exacto = directCatalogMemory.items.find((p) => normalizarTexto(p.nombre) === pNorm);
  if (exacto) return exacto;
  const palabras = pNorm.split(" ").filter((w) => w.length > 2);
  if (palabras.length === 0) return null;
  return (
    directCatalogMemory.items.find((p) => {
      const itemNorm = normalizarTexto(p.nombre);
      return palabras.every((w) => itemNorm.includes(w));
    }) || null
  );
}

/**
 * Busca productos de Bravo por texto con sus precios oficiales e imágenes.
 */
export async function buscarProductosSupermercadosRd(termino) {
  if (!termino || typeof termino !== "string") return [];
  const termNorm = normalizarTexto(termino);
  if (!termNorm) return [];

  try {
    const res = await fetch(`/api/supermercados/buscar?q=${encodeURIComponent(termino)}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.productos) && data.productos.length > 0) {
        return data.productos;
      }
    }
  } catch {}

  const { items } = await obtenerCatalogoBravoDirecto();
  const words = termNorm.split(" ").filter((w) => w.length > 1);
  const matches = items
    .filter((p) => {
      const pn = normalizarTexto(p.nombre);
      return words.length > 0 && words.every((w) => pn.includes(w));
    })
    .slice(0, 8);

  const imgs = await Promise.all(matches.map((m) => resolverImagenDirectaBrowser(m.nombre)));
  return matches.map((m, idx) => ({
    ...m,
    imagenUrl: m.imagenUrl || imgs[idx] || null,
  }));
}

/**
 * Encuentra automáticamente la mejor imagen de producto.
 */
export async function buscarImagenParaProducto(nombreProducto) {
  if (!nombreProducto) return null;
  try {
    const res = await fetch(`/api/supermercados/buscar?q=${encodeURIComponent(nombreProducto)}`);
    if (res.ok) {
      const data = await res.json();
      const primero = data?.productos?.[0];
      if (primero?.imagenUrl) return primero.imagenUrl;
    }
  } catch {}
  return resolverImagenDirectaBrowser(nombreProducto);
}

/**
 * Obtiene el catálogo paginado de Supermercados Bravo con precios oficiales en RD$.
 * Si el backend /api no está disponible (ej. hosting estático), consulta Bravo directamente o usa el catálogo integrado.
 */
export async function obtenerCatalogoBravo({ q = "", categoria = "Todas", page = 1, limit = 24, refresh = false } = {}) {
  const params = new URLSearchParams({
    q: String(q || ""),
    categoria: String(categoria || "Todas"),
    page: String(page),
    limit: String(limit),
  });
  if (refresh) params.set("refresh", "1");

  try {
    const res = await fetch(`/api/supermercados/catalogo-bravo?${params.toString()}`);
    if (res.ok) {
      const ct = res.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        return await res.json();
      }
    }
  } catch {}

  // Respaldo directo en navegador (para GitHub Pages / Firebase Hosting / sin servidor Express)
  const { items: allItems, fetchedAt } = await obtenerCatalogoBravoDirecto({ refresh });
  const qNorm = normalizarTexto(q);
  const palabras = qNorm ? qNorm.split(" ").filter((w) => w.length > 0) : [];
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(48, Math.max(6, Number(limit) || 24));

  const filtrados = allItems.filter((item) => {
    if (categoria && categoria !== "Todas" && item.categoria !== categoria) return false;
    if (palabras.length > 0) {
      const hay = normalizarTexto(`${item.nombre} ${item.categoria}`);
      return palabras.every((w) => hay.includes(w));
    }
    return true;
  });

  const start = (safePage - 1) * safeLimit;
  const paginados = filtrados.slice(start, start + safeLimit).map((item) => ({
    ...item,
    imagenUrl: item.imagenUrl || directImageCache.get(normalizarTexto(item.nombre)) || null,
  }));

  const categoriasDisponibles = ["Todas", ...Array.from(new Set(allItems.map((i) => i.categoria))).sort()];
  const ultimaActualizacionMs = fetchedAt || Date.now();

  return {
    total: filtrados.length,
    totalCatalogo: allItems.length,
    page: safePage,
    limit: safeLimit,
    categorias: categoriasDisponibles,
    productos: paginados,
    ultimaActualizacionMs,
    proximaActualizacionMs: ultimaActualizacionMs + BRAVO_SYNC_INTERVAL_MS,
    cambiosCatalogo: [],
    fuente: "Supermercados Bravo (superbravo.com.do)",
  };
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

  try {
    const res = await fetch("/api/supermercados/bravo/sincronizar-precios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productosUsuario: payload }),
    });
    if (res.ok) {
      const ct = res.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        return await res.json();
      }
    }
  } catch {}

  // Respaldo directo en navegador cuando no hay servidor Express
  const { items: catalogoBravo } = await obtenerCatalogoBravoDirecto({ refresh: true });
  const now = Date.now();
  const mapaExacto = new Map();
  for (const item of catalogoBravo) {
    mapaExacto.set(normalizarTexto(item.nombre), item);
    if (item.nombreOriginal) {
      mapaExacto.set(normalizarTexto(item.nombreOriginal), item);
    }
  }

  let coincidenciasUsuario = 0;
  const actualizacionesUsuario = [];

  for (const prod of payload) {
    const clave = normalizarTexto(prod.name);
    if (!clave) continue;

    let matchBravo = mapaExacto.get(clave) || null;
    const esProductoBravo =
      prod.tienda === "Supermercados Bravo" ||
      String(prod.urlReferencia || "").includes("superbravo.com.do");

    if (!matchBravo && esProductoBravo) {
      const words = clave.split(" ").filter((w) => w.length > 2);
      if (words.length >= 2) {
        matchBravo =
          catalogoBravo.find((b) => {
            const bn = normalizarTexto(b.nombre);
            return words.every((w) => bn.includes(w));
          }) || null;
      }
    }

    if (!matchBravo) continue;
    coincidenciasUsuario++;

    if (Math.abs(matchBravo.precio - prod.price) >= 0.01) {
      actualizacionesUsuario.push({
        id: prod.id,
        nombre: prod.name,
        precioAnterior: prod.price,
        precioNuevo: matchBravo.precio,
        diferencia: Number((matchBravo.precio - prod.price).toFixed(2)),
        fuente: matchBravo.fuente,
      });
    }
  }

  return {
    ok: true,
    ultimaActualizacionMs: now,
    proximaActualizacionMs: now + BRAVO_SYNC_INTERVAL_MS,
    totalCatalogo: catalogoBravo.length,
    coincidenciasUsuario,
    actualizacionesUsuario,
    cambiosCatalogo: [],
    fuente: "Supermercados Bravo (superbravo.com.do)",
  };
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
    data: { url: "./?tab=catalogo" },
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
    if (res.ok) {
      const ct = res.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = await res.json();
        return data?.imagenes || {};
      }
    }
  } catch {}

  const unicos = Array.from(new Set(nombres.filter((n) => typeof n === "string" && n.trim().length >= 2))).slice(0, 30);
  const imagenes = {};
  const concurrency = 4;
  for (let i = 0; i < unicos.length; i += concurrency) {
    const batch = unicos.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(async (nombre) => ({ nombre, img: await resolverImagenDirectaBrowser(nombre) }))
    );
    for (const r of results) {
      imagenes[r.nombre] = r.img;
    }
  }
  return imagenes;
}
