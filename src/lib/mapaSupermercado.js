// Motor de mapa indoor y ruta inteligente de compras por supermercado.
// Permite mapear pasillos/zonas en un plano 2D interactivo, aprender el orden
// real de recorrido al marcar productos y generar una ruta guiada tipo retail
// para la próxima visita.

export const VIEWBOX_W = 100;
export const VIEWBOX_H = 72;

export const ZONAS_DEFAULT_SUPERMERCADO = [
  { id: "entrada", nombre: "Entrada", corta: "Entrada", tipo: "entrada", orden: 0, x: 3, y: 60, w: 22, h: 9 },
  { id: "frutas", nombre: "Frutas y Verduras", corta: "Frutas", tipo: "zona", orden: 1, x: 3, y: 17, w: 15, h: 38 },
  { id: "panaderia", nombre: "Panadería", corta: "Panadería", tipo: "zona", orden: 2, x: 3, y: 3, w: 22, h: 10 },
  { id: "carnes", nombre: "Carnes y Embutidos", corta: "Carnes", tipo: "zona", orden: 3, x: 28, y: 3, w: 32, h: 10 },
  { id: "lacteos", nombre: "Lácteos y Huevos", corta: "Lácteos", tipo: "zona", orden: 4, x: 63, y: 3, w: 34, h: 10 },
  { id: "pasillo-1", nombre: "Pasillo 1 · Despensa", corta: "P1", tipo: "pasillo", orden: 5, x: 23, y: 19, w: 11, h: 34 },
  { id: "pasillo-2", nombre: "Pasillo 2 · Bebidas", corta: "P2", tipo: "pasillo", orden: 6, x: 38, y: 19, w: 11, h: 34 },
  { id: "pasillo-3", nombre: "Pasillo 3 · Limpieza", corta: "P3", tipo: "pasillo", orden: 7, x: 53, y: 19, w: 11, h: 34 },
  { id: "pasillo-4", nombre: "Pasillo 4 · Higiene", corta: "P4", tipo: "pasillo", orden: 8, x: 68, y: 19, w: 11, h: 34 },
  { id: "congelados", nombre: "Congelados", corta: "Congelados", tipo: "zona", orden: 9, x: 84, y: 17, w: 13, h: 38 },
  { id: "cajas", nombre: "Cajas", corta: "Cajas", tipo: "cajas", orden: 10, x: 31, y: 60, w: 66, h: 9 },
];

export function normalizarSlug(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}

export function normalizarClaveTienda(proveedorId, proveedorNombre) {
  const porNombre = normalizarSlug(proveedorNombre);
  if (porNombre) return porNombre;
  const porId = normalizarSlug(proveedorId);
  if (porId) return porId;
  return "supermercado-general";
}

export function normalizarClaveProducto(productId, productName) {
  const idLimpio = normalizarSlug(productId);
  if (idLimpio && !idLimpio.startsWith("ext-")) return `id-${idLimpio}`;
  const nomLimpio = normalizarSlug(productName);
  return nomLimpio ? `nm-${nomLimpio}` : "prod-sin-clave";
}

export function crearMapaDefault(tiendaKey, tiendaNombre) {
  return {
    tiendaKey: tiendaKey || "supermercado-general",
    tiendaNombre: tiendaNombre || "Supermercado",
    zonas: ZONAS_DEFAULT_SUPERMERCADO.map((z) => ({ ...z })),
    productos: {},
    trazoCaminado: [],
    etiquetasCaminadas: [],
  };
}

export function normalizarMapa(raw, tiendaKey, tiendaNombre) {
  const base = crearMapaDefault(tiendaKey, tiendaNombre);
  if (!raw || typeof raw !== "object") return base;
  const zonas =
    Array.isArray(raw.zonas) && raw.zonas.length >= 2
      ? raw.zonas.map((z, idx) => ({
          id: String(z.id || `zona-${idx}`),
          nombre: String(z.nombre || `Zona ${idx + 1}`).slice(0, 60),
          corta: String(z.corta || z.nombre || `Z${idx + 1}`).slice(0, 14),
          tipo: ["entrada", "cajas", "pasillo", "zona"].includes(z.tipo) ? z.tipo : "zona",
          orden: Number.isFinite(Number(z.orden)) ? Number(z.orden) : idx,
          x: Math.max(1, Math.min(VIEWBOX_W - 8, Number(z.x) || 5)),
          y: Math.max(1, Math.min(VIEWBOX_H - 6, Number(z.y) || 5)),
          w: Math.max(6, Math.min(VIEWBOX_W - 2, Number(z.w) || 12)),
          h: Math.max(6, Math.min(VIEWBOX_H - 2, Number(z.h) || 12)),
        }))
      : base.zonas;

  const productos =
    raw.productos && typeof raw.productos === "object" && !Array.isArray(raw.productos)
      ? raw.productos
      : {};

  const trazoCaminado = Array.isArray(raw.trazoCaminado)
    ? raw.trazoCaminado
        .filter((p) => p && Number.isFinite(Number(p.mx)) && Number.isFinite(Number(p.my)))
        .slice(-600)
        .map((p) => ({ mx: Number(p.mx), my: Number(p.my) }))
    : [];

  const etiquetasCaminadas = Array.isArray(raw.etiquetasCaminadas)
    ? raw.etiquetasCaminadas
        .filter((e) => e && typeof e.nombre === "string" && Number.isFinite(Number(e.mx)) && Number.isFinite(Number(e.my)))
        .slice(0, 40)
        .map((e, idx) => ({
          id: String(e.id || `etq-${idx}`),
          nombre: e.nombre.slice(0, 40),
          mx: Number(e.mx),
          my: Number(e.my),
        }))
    : [];

  return {
    tiendaKey: raw.tiendaKey || base.tiendaKey,
    tiendaNombre: raw.tiendaNombre || base.tiendaNombre,
    zonas,
    productos,
    trazoCaminado,
    etiquetasCaminadas,
  };
}

/**
 * Proyecta un conjunto de coordenadas en metros (mx, my) al viewBox SVG (100x72)
 * conservando proporciones reales (escala isotrópica) y calculando la barra de escala.
 */
export function proyectarRecorridoCaminado({
  trazo = [],
  etiquetas = [],
  pines = [],
  posicionActual = null,
}) {
  const todos = [
    ...(trazo || []),
    ...(etiquetas || []),
    ...(pines || []),
    ...(posicionActual ? [posicionActual] : []),
  ].filter((p) => p && Number.isFinite(Number(p.mx)) && Number.isFinite(Number(p.my)));

  if (todos.length === 0) {
    todos.push({ mx: 0, my: 0 });
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of todos) {
    const x = Number(p.mx);
    const y = Number(p.my);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  // Span mínimo de 8m x 6m para que los primeros pasos se vean proporcionados
  const spanX = Math.max(8, maxX - minX + 3);
  const spanY = Math.max(6, maxY - minY + 3);
  const padX = 8;
  const padY = 7;
  const usableW = VIEWBOX_W - padX * 2;
  const usableH = VIEWBOX_H - padY * 2;
  const scale = Math.min(usableW / spanX, usableH / spanY);

  const midMX = (minX + maxX) / 2;
  const midMY = (minY + maxY) / 2;

  const toSvg = (mx, my) => ({
    x: Math.round((VIEWBOX_W / 2 + (Number(mx) - midMX) * scale) * 10) / 10,
    y: Math.round((VIEWBOX_H / 2 + (Number(my) - midMY) * scale) * 10) / 10,
  });

  // Calcular barra de escala legible (1m, 2m, 5m, 10m, 20m)
  const posiblesMetros = [1, 2, 5, 10, 20, 50];
  let metrosBarra = 2;
  for (const m of posiblesMetros) {
    if (m * scale >= 9 && m * scale <= 26) {
      metrosBarra = m;
      break;
    }
  }
  const anchoBarraSvg = Math.round(metrosBarra * scale * 10) / 10;

  return {
    toSvg,
    scale,
    metrosBarra,
    anchoBarraSvg,
  };
}

export function centroDeZona(z) {
  if (!z) return { x: 50, y: 36 };
  return {
    x: Math.round((z.x + z.w / 2) * 10) / 10,
    y: Math.round((z.y + z.h / 2) * 10) / 10,
  };
}

export function encontrarZonaEnPunto(zonas, x, y) {
  const comprables = (zonas || []).filter((z) => z.tipo !== "entrada" && z.tipo !== "cajas");
  if (comprables.length === 0) return null;

  // 1. Coincidencia exacta dentro del rectángulo de la zona/pasillo
  for (const z of comprables) {
    if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
      return z;
    }
  }

  // 2. Si el usuario tocó el pasillo peatonal junto a la góndola, elegir la zona más cercana
  let mejor = null;
  let mejorDist = Infinity;
  for (const z of comprables) {
    const cx = Math.max(z.x, Math.min(x, z.x + z.w));
    const cy = Math.max(z.y, Math.min(y, z.y + z.h));
    const dist = Math.hypot(x - cx, y - cy);
    if (dist < mejorDist) {
      mejorDist = dist;
      mejor = z;
    }
  }
  return mejorDist <= 16 ? mejor : null;
}

export function buscarUbicacionItem(mapa, item) {
  if (!mapa?.productos || !item) return null;
  const kPrimary = normalizarClaveProducto(item.productId, item.productName);
  if (mapa.productos[kPrimary]) {
    return { key: kPrimary, data: mapa.productos[kPrimary] };
  }
  const kByName = normalizarClaveProducto(null, item.productName);
  if (mapa.productos[kByName]) {
    return { key: kByName, data: mapa.productos[kByName] };
  }
  // Búsqueda tolerante por nombre normalizado dentro de los valores guardados
  const normName = normalizarSlug(item.productName);
  if (normName) {
    for (const [k, val] of Object.entries(mapa.productos)) {
      if (normalizarSlug(val?.productName) === normName) {
        return { key: k, data: val };
      }
    }
  }
  return null;
}

export function sugerirZonaPorCategoria(zonas, categoria) {
  const norm = normalizarSlug(categoria);
  if (!norm || !Array.isArray(zonas)) return null;
  const comprables = zonas.filter((z) => z.tipo !== "entrada" && z.tipo !== "cajas");
  const reglas = [
    { kw: ["fruta", "verdura", "vegetal", "hortaliza"], target: ["fruta", "verdura"] },
    { kw: ["pan", "reposteria", "horno"], target: ["panaderia", "pan"] },
    { kw: ["carne", "pollo", "pescado", "embutido", "jamon"], target: ["carne", "embutido"] },
    { kw: ["lacteo", "leche", "queso", "yogur", "huevo", "mantequilla"], target: ["lacteo", "huevo"] },
    { kw: ["bebida", "agua", "jugo", "refresco", "cafe"], target: ["bebida", "pasillo-2"] },
    { kw: ["limpieza", "detergente", "cloro", "hogar"], target: ["limpieza", "pasillo-3"] },
    { kw: ["higiene", "personal", "shampoo", "jabon", "salud", "farmacia"], target: ["higiene", "pasillo-4"] },
    { kw: ["congelado", "helado", "hielo"], target: ["congelado"] },
    { kw: ["alimento", "despensa", "arroz", "pasta", "enlatado", "grano"], target: ["despensa", "pasillo-1"] },
  ];
  for (const r of reglas) {
    if (r.kw.some((k) => norm.includes(k))) {
      const encontrada = comprables.find((z) =>
        r.target.some((t) => normalizarSlug(z.nombre).includes(t) || normalizarSlug(z.id).includes(t))
      );
      if (encontrada) return encontrada;
    }
  }
  return null;
}

/**
 * Calcula la ruta inteligente de compra presencial combinando:
 * 1) Ubicaciones exactas en pasillos/zonas del plano 2D
 * 2) Orden real aprendido de recorridos anteriores
 */
export function calcularRutaCompra(items = [], mapa) {
  const zonas = mapa?.zonas || ZONAS_DEFAULT_SUPERMERCADO;
  const zonasPorId = new Map(zonas.map((z) => [z.id, z]));

  const enriquecidos = (items || []).map((item, originalIdx) => {
    const match = buscarUbicacionItem(mapa, item);
    const data = match?.data || null;
    const zona = data?.zonaId ? zonasPorId.get(data.zonaId) || null : null;
    const centro = zona ? centroDeZona(zona) : null;
    const pinX = Number.isFinite(Number(data?.x)) ? Number(data.x) : centro?.x ?? null;
    const pinY = Number.isFinite(Number(data?.y)) ? Number(data.y) : centro?.y ?? null;

    return {
      item,
      originalIdx,
      productKey: match?.key || normalizarClaveProducto(item.productId, item.productName),
      ubicacion: data,
      zona,
      pinX,
      pinY,
      estaMapeado: Boolean(zona),
      ordenRecorrido: Number.isFinite(Number(data?.ordenRecorrido))
        ? Number(data.ordenRecorrido)
        : null,
    };
  });

  // Orden inteligente de recorrido: primero por orden de zona en el plano, luego por orden aprendido
  const ordenados = [...enriquecidos].sort((a, b) => {
    if (a.estaMapeado && !b.estaMapeado) return -1;
    if (!a.estaMapeado && b.estaMapeado) return 1;

    if (a.estaMapeado && b.estaMapeado) {
      if (a.zona.orden !== b.zona.orden) return a.zona.orden - b.zona.orden;
      if (a.ordenRecorrido != null && b.ordenRecorrido != null && a.ordenRecorrido !== b.ordenRecorrido) {
        return a.ordenRecorrido - b.ordenRecorrido;
      }
      if (a.pinY != null && b.pinY != null && a.pinY !== b.pinY) {
        return a.pinY - b.pinY;
      }
      return a.originalIdx - b.originalIdx;
    }

    if (a.ordenRecorrido != null && b.ordenRecorrido != null && a.ordenRecorrido !== b.ordenRecorrido) {
      return a.ordenRecorrido - b.ordenRecorrido;
    }
    if (a.ordenRecorrido != null && b.ordenRecorrido == null) return -1;
    if (a.ordenRecorrido == null && b.ordenRecorrido != null) return 1;
    return a.originalIdx - b.originalIdx;
  });

  // Agrupar paradas por zona en orden de recorrido
  const paradasMap = new Map();
  for (const entry of ordenados) {
    if (!entry.zona) continue;
    if (!paradasMap.has(entry.zona.id)) {
      paradasMap.set(entry.zona.id, {
        zona: entry.zona,
        items: [],
        pendientes: 0,
        comprados: 0,
      });
    }
    const p = paradasMap.get(entry.zona.id);
    p.items.push(entry);
    if (entry.item.comprado) p.comprados += 1;
    else p.pendientes += 1;
  }

  const paradas = Array.from(paradasMap.values())
    .sort((a, b) => a.zona.orden - b.zona.orden)
    .map((p, idx) => ({ ...p, numeroParada: idx + 1 }));

  const numeroParadaPorZona = new Map(paradas.map((p) => [p.zona.id, p.numeroParada]));
  for (const entry of ordenados) {
    entry.numeroParada = entry.zona ? numeroParadaPorZona.get(entry.zona.id) : null;
  }

  const paradasPendientes = paradas.filter((p) => p.pendientes > 0);
  const siguienteParada = paradasPendientes[0] || null;
  const proximaDespues = paradasPendientes[1] || null;

  // Polilínea de ruta estilo retail: Entrada -> Paradas pendientes -> Cajas
  const zonaEntrada = zonas.find((z) => z.tipo === "entrada");
  const zonaCajas = zonas.find((z) => z.tipo === "cajas");
  const puntosRuta = [];
  if (paradasPendientes.length > 0) {
    if (zonaEntrada) puntosRuta.push(centroDeZona(zonaEntrada));
    for (const p of paradasPendientes) {
      puntosRuta.push(centroDeZona(p.zona));
    }
    if (zonaCajas) puntosRuta.push(centroDeZona(zonaCajas));
  }

  const mapeadosCount = enriquecidos.filter((e) => e.estaMapeado).length;
  const aprendidosCount = enriquecidos.filter((e) => e.ordenRecorrido != null).length;

  return {
    ordenados,
    enriquecidos,
    paradas,
    paradasPendientes,
    siguienteParada,
    proximaDespues,
    puntosRuta,
    mapeadosCount,
    aprendidosCount,
    sinUbicarCount: enriquecidos.length - mapeadosCount,
  };
}
