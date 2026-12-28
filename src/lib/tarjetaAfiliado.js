import { BrowserMultiFormatReader } from "@zxing/browser";
import { BarcodeFormat } from "@zxing/library";

function normalizarTexto(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Indica si una entidad tiene una tarjeta de afiliado/fidelidad registrada
 * (ya sea por código digital o por foto de frente/reverso).
 */
export function tieneTarjetaAfiliado(entidad) {
  const t = entidad?.tarjetaAfiliado;
  if (!t || typeof t !== "object") return false;
  return Boolean(
    String(t.codigo || "").trim() ||
      String(t.imagenFrente || "").trim() ||
      String(t.imagenReverso || "").trim()
  );
}

function buscarEntidadPorTexto(texto, entidades = []) {
  const buscado = normalizarTexto(texto);
  if (!buscado) return null;
  return (
    entidades.find((e) => normalizarTexto(e.name) === buscado) ||
    entidades.find((e) => {
      const n = normalizarTexto(e.name);
      return n.length >= 4 && (n.includes(buscado) || buscado.includes(n));
    }) ||
    null
  );
}

/**
 * Encuentra la entidad correspondiente a una orden de compra:
 * 1) por proveedorId,
 * 2) por proveedorNombre,
 * 3) como respaldo inteligente, infiriéndola desde los productos de la orden
 *    (útil cuando la orden se armó desde el catálogo sin asignar proveedor).
 */
export function resolverEntidadOrden(orden, entidades = [], products = []) {
  if (!orden || !Array.isArray(entidades) || entidades.length === 0) return null;
  if (orden.proveedorId) {
    const exacta = entidades.find((e) => e.docId === orden.proveedorId || e.id === orden.proveedorId);
    if (exacta) return exacta;
  }
  const porNombre = buscarEntidadPorTexto(orden.proveedorNombre, entidades);
  if (porNombre) return porNombre;

  const items = Array.isArray(orden.items) ? orden.items : [];
  if (items.length === 0) return null;

  const prodMap = new Map();
  if (Array.isArray(products)) {
    for (const p of products) {
      if (p?.id) prodMap.set(p.id, p);
    }
  }

  const conteo = new Map(); // docId -> { entidad, count }
  for (const it of items) {
    const prod = it.productId ? prodMap.get(it.productId) : null;
    let ent = null;
    if (prod?.entidadId) {
      ent = entidades.find((e) => e.docId === prod.entidadId || e.id === prod.entidadId) || null;
    }
    if (!ent) {
      const candidato = prod?.entidadName || prod?.tienda || it.tienda || "";
      ent = buscarEntidadPorTexto(candidato, entidades);
    }
    if (!ent) {
      const url = String(prod?.urlReferencia || it.enlace || "").toLowerCase();
      if (url.includes("superbravo") || url.includes("bravova")) {
        ent = entidades.find((e) => /bravo/i.test(e.name || "")) || null;
      }
    }
    if (ent?.docId) {
      const prev = conteo.get(ent.docId);
      conteo.set(ent.docId, { entidad: ent, count: (prev?.count || 0) + 1 });
    }
  }

  if (conteo.size === 0) return null;
  const ordenados = Array.from(conteo.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return Number(tieneTarjetaAfiliado(b.entidad)) - Number(tieneTarjetaAfiliado(a.entidad));
  });
  return ordenados[0].entidad;
}

/**
 * Mapea el formato detectado por ZXing o BarcodeDetector a los formatos
 * soportados para renderizar la tarjeta virtual.
 */
export function normalizarFormatoCodigo(rawFormat, codigo = "") {
  if (rawFormat === BarcodeFormat.QR_CODE || rawFormat === BarcodeFormat.AZTEC || rawFormat === BarcodeFormat.DATA_MATRIX) {
    return "QR";
  }
  if (rawFormat === BarcodeFormat.EAN_13) {
    return /^\d{12,13}$/.test(String(codigo).trim()) ? "EAN13" : "CODE128";
  }
  if (typeof rawFormat === "string") {
    const low = rawFormat.toLowerCase();
    if (low.includes("qr") || low.includes("aztec") || low.includes("data_matrix")) return "QR";
    if (low.includes("ean_13") || low === "ean13") {
      return /^\d{12,13}$/.test(String(codigo).trim()) ? "EAN13" : "CODE128";
    }
  }
  return "CODE128";
}

/**
 * Formatea un código numérico largo en bloques de 4 dígitos para lectura rápida
 * en caja (si el cajero necesita digitarlo manualmente).
 */
export function formatearCodigoLegible(codigo) {
  const clean = String(codigo || "").trim();
  if (!clean) return "";
  if (/^\d{8,24}$/.test(clean)) {
    return clean.replace(/(.{4})/g, "$1 ").trim();
  }
  return clean;
}

/**
 * Comprime una imagen (File o Blob) a JPEG data URL con dimensiones y peso
 * aptos para guardar ambos lados de la tarjeta dentro de un documento Firestore.
 */
export async function comprimirImagenTarjeta(file, { maxWidth = 960, maxBytes = 175000 } = {}) {
  const originalUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen seleccionada."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("El archivo no parece ser una imagen válida."));
    el.src = originalUrl;
  });

  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  let dataUrl = canvas.toDataURL("image/jpeg", 0.82);
  const calidades = [0.72, 0.62, 0.52, 0.42];
  for (const q of calidades) {
    if (dataUrl.length <= maxBytes) break;
    dataUrl = canvas.toDataURL("image/jpeg", q);
  }

  // Si aún supera maxBytes (imagen muy detallada), reducimos un poco la resolución
  if (dataUrl.length > maxBytes) {
    const c2 = document.createElement("canvas");
    c2.width = Math.max(1, Math.round(w * 0.72));
    c2.height = Math.max(1, Math.round(h * 0.72));
    const ctx2 = c2.getContext("2d");
    ctx2.fillStyle = "#ffffff";
    ctx2.fillRect(0, 0, c2.width, c2.height);
    ctx2.drawImage(img, 0, 0, c2.width, c2.height);
    dataUrl = c2.toDataURL("image/jpeg", 0.65);
  }

  return { dataUrl, originalUrl };
}

/**
 * Intenta detectar automáticamente un código de barras o QR desde una imagen
 * (primero con BarcodeDetector nativo si existe, y luego con ZXing).
 */
export async function detectarCodigoEnImagen(imageUrl) {
  if (!imageUrl) return null;

  // 1. Intentar BarcodeDetector nativo (muy preciso en Chrome/Android/Safari modernos)
  if (typeof window !== "undefined" && "BarcodeDetector" in window) {
    try {
      const detector = new window.BarcodeDetector({
        formats: ["code_128", "ean_13", "ean_8", "upc_a", "upc_e", "qr_code", "code_39", "itf", "codabar", "pdf417"],
      });
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = imageUrl;
      });
      const results = await detector.detect(img);
      if (results && results.length > 0 && results[0].rawValue) {
        const text = String(results[0].rawValue).trim();
        return {
          codigo: text,
          formatoCodigo: normalizarFormatoCodigo(results[0].format, text),
        };
      }
    } catch {
      // Continuar con ZXing
    }
  }

  // 2. Respaldo universal con @zxing/browser
  try {
    const reader = new BrowserMultiFormatReader();
    const res = await reader.decodeFromImageUrl(imageUrl);
    if (res && res.getText()) {
      const text = String(res.getText()).trim();
      const rawFmt = typeof res.getBarcodeFormat === "function" ? res.getBarcodeFormat() : null;
      return {
        codigo: text,
        formatoCodigo: normalizarFormatoCodigo(rawFmt, text),
      };
    }
  } catch {
    // No se detectó código en esta imagen (normal en fotos del frente de la tarjeta)
  }

  return null;
}
