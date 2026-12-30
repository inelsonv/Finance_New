import { BrowserMultiFormatReader } from "@zxing/browser";
import { BarcodeFormat } from "@zxing/library";

function normalizarTexto(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export const PLANTILLA_BRAVISIMO = {
  habilitado: true,
  nombrePrograma: "Club Bravísimo",
  montoPorPunto: 100,
  puntosPorMonto: 1,
  valorPorPunto: 1,
  minimoRedencion: 100,
  vencimientoDia: 31,
  vencimientoMes: 3,
  vencimientoTexto: "31 de marzo del año siguiente",
  costoDuplicadoPuntos: 100,
  plazoReclamacionDias: 30,
  tiempoActivacionHoras: 24,
  excluyeBonos: true,
  requiereTitularYCedula: true,
  beneficios: [
    "Acumulas el 1% del valor de tu compra en puntos para pagar productos en el supermercado.",
    "Participas automáticamente en promociones y sorteos.",
    "Mantener la membresía actualizada facilita tu localización en caso de resultar ganador(a).",
    "Acumulas cupones de descuento en la promoción «Te devolvemos el Valor de tu Compra» mientras esté vigente.",
    "Emisión gratuita (solicítala en Servicio al Cliente presentando tu cédula de identidad).",
  ],
  normas: [
    "Por cada RD$100 consumidos recibes 1 punto Bravísimo (1 punto = RD$1). Canjeable desde 100 puntos.",
    "Siempre debes presentar tu tarjeta de membresía para acumular y redimir puntos.",
    "Para redimir puntos es imprescindible ser el titular, presentar cédula de identidad y firmar el voucher impreso en caja.",
    "Los puntos acumulados durante un año vencen el 31 de marzo del año siguiente.",
    "Tiempo de digitación inicial no mayor a 24 horas: aunque tu nombre no aparezca en pantalla la primera vez, los puntos ya se acumulan.",
    "La emisión es gratuita; la reposición por pérdida cuesta 100 puntos descontados del saldo acumulado.",
    "Dispones de 30 días calendario desde la redención para cualquier reclamación.",
    "En la compra de bonos no se acumula el 1%; los puntos se generan al pagar una compra con esos bonos.",
    "Mantén tus datos actualizados (nombre, cédula y teléfono obligatorios) en Servicio al Cliente.",
    "En caso de fallecimiento del titular, solo el cónyuge (acta de defunción y matrimonio) o conviviente (declaración jurada ante notario y tres testigos) puede solicitar el canje.",
  ],
};

export const REGLAS_PUNTOS_DEFAULT = {
  habilitado: false,
  nombrePrograma: "",
  montoPorPunto: 100,
  puntosPorMonto: 1,
  valorPorPunto: 1,
  minimoRedencion: 100,
  vencimientoDia: 31,
  vencimientoMes: 3,
  vencimientoTexto: "",
  costoDuplicadoPuntos: 0,
  plazoReclamacionDias: 30,
  tiempoActivacionHoras: 24,
  excluyeBonos: false,
  requiereTitularYCedula: true,
  beneficios: [],
  normas: [],
};

export function esEntidadBravo(entidad) {
  const txt = `${entidad?.name || ""} ${entidad?.tarjetaAfiliado?.nombre || ""}`;
  return /bravo|brav[ií]sim/i.test(txt);
}

export function normalizarReglasPuntos(raw) {
  if (!raw || typeof raw !== "object") return { ...REGLAS_PUNTOS_DEFAULT };
  return {
    habilitado: Boolean(raw.habilitado),
    nombrePrograma: String(raw.nombrePrograma || "").trim(),
    montoPorPunto: Math.max(1, Number(raw.montoPorPunto) || 100),
    puntosPorMonto: Math.max(0.01, Number(raw.puntosPorMonto) || 1),
    valorPorPunto: Math.max(0.01, Number(raw.valorPorPunto) || 1),
    minimoRedencion: Math.max(0, Number(raw.minimoRedencion) || 0),
    vencimientoDia: Number(raw.vencimientoDia) || 0,
    vencimientoMes: Number(raw.vencimientoMes) || 0,
    vencimientoTexto: String(raw.vencimientoTexto || "").trim(),
    costoDuplicadoPuntos: Math.max(0, Number(raw.costoDuplicadoPuntos) || 0),
    plazoReclamacionDias: Math.max(0, Number(raw.plazoReclamacionDias) || 0),
    tiempoActivacionHoras: Math.max(0, Number(raw.tiempoActivacionHoras) || 0),
    excluyeBonos: Boolean(raw.excluyeBonos),
    requiereTitularYCedula: raw.requiereTitularYCedula !== false,
    beneficios: Array.isArray(raw.beneficios) ? raw.beneficios.filter(Boolean) : [],
    normas: Array.isArray(raw.normas) ? raw.normas.filter(Boolean) : [],
  };
}

export function normalizarEstadoPuntos(raw) {
  if (!raw || typeof raw !== "object") {
    return { saldo: 0, historial: [] };
  }
  return {
    saldo: Math.max(0, Number(raw.saldo) || 0),
    historial: Array.isArray(raw.historial) ? raw.historial : [],
  };
}

export function calcularPuntosCompra(monto, reglasRaw) {
  const reglas = normalizarReglasPuntos(reglasRaw);
  if (!reglas.habilitado) return 0;
  const valor = Number(monto) || 0;
  if (valor <= 0 || reglas.montoPorPunto <= 0) return 0;
  return Math.floor(valor / reglas.montoPorPunto) * reglas.puntosPorMonto;
}

export function calcularEquivalenciaPesos(puntos, reglasRaw) {
  const reglas = normalizarReglasPuntos(reglasRaw);
  const pts = Number(puntos) || 0;
  return Math.round(pts * reglas.valorPorPunto * 100) / 100;
}

export function calcularPorcentajeRetorno(reglasRaw) {
  const reglas = normalizarReglasPuntos(reglasRaw);
  if (reglas.montoPorPunto <= 0) return 0;
  return Math.round(((reglas.puntosPorMonto * reglas.valorPorPunto) / reglas.montoPorPunto) * 10000) / 100;
}

const MESES_ES_MAP = {
  ene: 1, enero: 1,
  feb: 2, febrero: 2,
  mar: 3, marzo: 3,
  abr: 4, abril: 4,
  may: 5, mayo: 5,
  jun: 6, junio: 6,
  jul: 7, julio: 7,
  ago: 8, agosto: 8,
  sep: 9, sept: 9, septiembre: 9, setiembre: 9,
  oct: 10, octubre: 10,
  nov: 11, noviembre: 11,
  dic: 12, diciembre: 12,
};

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/**
 * Calcula la próxima fecha de vencimiento de puntos según las reglas del comercio
 * (usa vencimientoDia/vencimientoMes o interpreta fechas en español en vencimientoTexto).
 */
export function calcularProximoVencimientoPuntos(reglasRaw, ahora = new Date()) {
  const reglas = normalizarReglasPuntos(reglasRaw);
  let dia = Number(reglas.vencimientoDia) || 0;
  let mes = Number(reglas.vencimientoMes) || 0;

  if ((!dia || !mes) && reglas.vencimientoTexto) {
    const norm = normalizarTexto(reglas.vencimientoTexto);
    const matchText = norm.match(/(\d{1,2})\s*(?:de\s+)?([a-z]+)/);
    if (matchText) {
      const d = parseInt(matchText[1], 10);
      const m = MESES_ES_MAP[matchText[2]];
      if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
        dia = d;
        mes = m;
      }
    } else {
      const matchSlash = norm.match(/(\d{1,2})[/-](\d{1,2})/);
      if (matchSlash) {
        const d = parseInt(matchSlash[1], 10);
        const m = parseInt(matchSlash[2], 10);
        if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
          dia = d;
          mes = m;
        }
      }
    }
  }

  if (!dia || !mes || mes < 1 || mes > 12 || dia < 1 || dia > 31) {
    return null;
  }

  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  let targetYear = hoy.getFullYear();
  let target = new Date(targetYear, mes - 1, dia);
  if (target < hoy) {
    targetYear += 1;
    target = new Date(targetYear, mes - 1, dia);
  }

  const diasRestantes = Math.round((target.getTime() - hoy.getTime()) / 86400000);
  const nivelAlerta =
    diasRestantes <= 30 ? "urgente" : diasRestantes <= 60 ? "proximo" : "normal";

  return {
    fecha: target,
    fechaTexto: `${dia} ${MESES_CORTOS[mes - 1]} ${targetYear}`,
    diasRestantes,
    nivelAlerta,
  };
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

function cargarImagenDirecta(src) {
  return new Promise((resolve, reject) => {
    const el = new Image();
    if (!String(src || "").startsWith("data:") && !String(src || "").startsWith("blob:")) {
      el.crossOrigin = "anonymous";
    }
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("El archivo no parece ser una imagen válida."));
    el.src = src;
  });
}

async function cargarImagen(src) {
  const clean = String(src || "").trim();
  if (!clean) throw new Error("No se proporcionó ninguna imagen.");
  if (clean.startsWith("data:") || clean.startsWith("blob:") || clean.startsWith("/")) {
    return cargarImagenDirecta(clean);
  }
  try {
    const img = await cargarImagenDirecta(clean);
    // Verificar que no esté contaminada por CORS al leer un pixel
    const probe = document.createElement("canvas");
    probe.width = 2;
    probe.height = 2;
    const pctx = probe.getContext("2d");
    pctx.drawImage(img, 0, 0, 2, 2);
    pctx.getImageData(0, 0, 1, 1);
    return img;
  } catch {
    // Reintentar vía proxy mismo origen para URLs externas (ej. Firebase Storage)
    return cargarImagenDirecta(`/api/imagen-proxy?url=${encodeURIComponent(clean)}`);
  }
}

function mediana(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function colorDistRGB(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114) * 1.732;
}

/**
 * Resuelve un sistema lineal Ax = b mediante eliminación gaussiana con pivoteo parcial.
 */
function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivot = r;
      }
    }
    if (maxAbs < 1e-10) return null;
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const diag = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

/**
 * Calcula matriz de homografía 3x3 que mapea 4 puntos de destino (x,y) -> 4 puntos de origen (u,v).
 */
function computeHomography(dstPts, srcPts) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = dstPts[i];
    const { x: u, y: v } = srcPts[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinearSystem(A, b);
  if (!h) return null;
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Ajusta una recta robusta (mínimos cuadrados con recorte de outliers) a un conjunto de puntos.
 * Si vertical=false ajusta y = m*x + c; si vertical=true ajusta x = m*y + c.
 */
function fitLineTrimmed(points, vertical = false) {
  if (!points || points.length < 4) return null;
  const fit = (pts) => {
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = vertical ? pts[i].y : pts[i].x;
      const b = vertical ? pts[i].x : pts[i].y;
      sx += a;
      sy += b;
      sxx += a * a;
      sxy += a * b;
    }
    const denom = n * sxx - sx * sx;
    if (Math.abs(denom) < 1e-6) {
      return { m: 0, c: sy / n };
    }
    const m = (n * sxy - sx * sy) / denom;
    const c = (sy - m * sx) / n;
    return { m, c };
  };

  let line = fit(points);
  // 2 rondas de rechazo de outliers (esquinas redondeadas, sombras o ruido)
  for (let round = 0; round < 2; round++) {
    const scored = points.map((p) => {
      const a = vertical ? p.y : p.x;
      const b = vertical ? p.x : p.y;
      return { p, err: Math.abs(b - (line.m * a + line.c)) };
    });
    scored.sort((a, b) => a.err - b.err);
    const keep = Math.max(4, Math.floor(scored.length * 0.72));
    line = fit(scored.slice(0, keep).map((s) => s.p));
  }
  return line;
}

/**
 * Intersecta una línea horizontal (y = mh*x + ch) con una línea vertical (x = mv*y + cv).
 */
function intersectHV(horiz, vert) {
  const denom = 1 - horiz.m * vert.m;
  if (Math.abs(denom) < 1e-6) return null;
  const y = (horiz.m * vert.c + horiz.c) / denom;
  const x = vert.m * y + vert.c;
  return { x, y };
}

/**
 * Detecta el cuadrilátero exacto y/o rectángulo limpio de una tarjeta dentro de
 * una captura de pantalla, PNG transparente o fotografía física.
 */
function analizarGeometriaTarjeta(img) {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (!natW || !natH || natW < 40 || natH < 40) return null;

  const maxDim = 480;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const w = Math.max(40, Math.round(natW * scale));
  const h = Math.max(40, Math.round(natH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // 1. Muestrear perímetro para detectar transparencia o color de fondo
  const borderR = [];
  const borderG = [];
  const borderB = [];
  let transparentBorder = 0;
  let totalBorder = 0;

  const sampleBorder = (x, y) => {
    const i = (y * w + x) * 4;
    totalBorder++;
    if (data[i + 3] < 220) {
      transparentBorder++;
    } else {
      borderR.push(data[i]);
      borderG.push(data[i + 1]);
      borderB.push(data[i + 2]);
    }
  };

  const stepX = Math.max(1, Math.floor(w / 72));
  const stepY = Math.max(1, Math.floor(h / 72));
  for (let x = 0; x < w; x += stepX) {
    sampleBorder(x, 0);
    sampleBorder(x, 1);
    sampleBorder(x, h - 1);
    sampleBorder(x, h - 2);
  }
  for (let y = 0; y < h; y += stepY) {
    sampleBorder(0, y);
    sampleBorder(1, y);
    sampleBorder(w - 1, y);
    sampleBorder(w - 2, y);
  }

  const transparentFrac = totalBorder > 0 ? transparentBorder / totalBorder : 0;
  const hasTransparency = transparentFrac >= 0.12;
  const bgR = borderR.length ? mediana(borderR) : 255;
  const bgG = borderG.length ? mediana(borderG) : 255;
  const bgB = borderB.length ? mediana(borderB) : 255;
  const bgColor = { r: bgR, g: bgG, b: bgB };

  let uniformCount = 0;
  for (let k = 0; k < borderR.length; k++) {
    if (colorDistRGB(borderR[k], borderG[k], borderB[k], bgR, bgG, bgB) <= 22) {
      uniformCount++;
    }
  }
  const uniformFrac = borderR.length > 0 ? uniformCount / borderR.length : 0;

  // Calcular gradiente Sobel rápido para evitar invadir tarjetas claras sobre fondo blanco
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  const edgeMag = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const gx =
        -gray[(y - 1) * w + (x - 1)] +
        gray[(y - 1) * w + (x + 1)] -
        2 * gray[y * w + (x - 1)] +
        2 * gray[y * w + (x + 1)] -
        gray[(y + 1) * w + (x - 1)] +
        gray[(y + 1) * w + (x + 1)];
      const gy =
        -gray[(y - 1) * w + (x - 1)] -
        2 * gray[(y - 1) * w + x] -
        gray[(y - 1) * w + (x + 1)] +
        gray[(y + 1) * w + (x - 1)] +
        2 * gray[(y + 1) * w + x] +
        gray[(y + 1) * w + (x + 1)];
      edgeMag[y * w + x] = Math.hypot(gx, gy) * 0.25;
    }
  }

  let fgMask = null;
  let segmented = false;

  if (hasTransparency) {
    // Caso A: PNG con transparencia exterior
    fgMask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (data[i * 4 + 3] >= 232) fgMask[i] = 1;
    }
    segmented = true;
  } else if (uniformFrac >= 0.52) {
    // Caso B: Fondo uniforme / blanco / gris / captura de app con posible sombra
    const bgMask = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let qHead = 0;
    let qTail = 0;

    const bgLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
    const isLightBg = bgLuma >= 195;

    const isBgPixel = (idx) => {
      const p = idx * 4;
      const a = data[p + 3];
      if (a < 225) return true;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const dist = colorDistRGB(r, g, b, bgR, bgG, bgB);
      if (dist <= 16) return true;
      // Sombra difusa grisácea alrededor de la tarjeta sobre fondo blanco/claro
      if (isLightBg && dist <= 56) {
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        if (sat <= 22 && luma >= 158 && edgeMag[idx] < 24) return true;
      }
      if (dist <= 30 && edgeMag[idx] < 20) return true;
      return false;
    };

    const enqueueIfBg = (x, y) => {
      const idx = y * w + x;
      if (bgMask[idx]) return;
      if (isBgPixel(idx)) {
        bgMask[idx] = 1;
        queue[qTail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      enqueueIfBg(x, 0);
      enqueueIfBg(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      enqueueIfBg(0, y);
      enqueueIfBg(w - 1, y);
    }

    while (qHead < qTail) {
      const cur = queue[qHead++];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      if (cx > 0) enqueueIfBg(cx - 1, cy);
      if (cx < w - 1) enqueueIfBg(cx + 1, cy);
      if (cy > 0) enqueueIfBg(cx, cy - 1);
      if (cy < h - 1) enqueueIfBg(cx, cy + 1);
    }

    fgMask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (!bgMask[i]) fgMask[i] = 1;
    }
    segmented = true;
  }

  if (segmented && fgMask) {
    // Extraer componentes conexos y puntuar el que mejor corresponde a una tarjeta CR80
    const compId = new Int32Array(w * h);
    const bfsQ = new Int32Array(w * h);
    let nextId = 1;
    let bestComp = null;
    let bestScore = -1;

    for (let i = 0; i < w * h; i++) {
      if (!fgMask[i] || compId[i]) continue;
      const id = nextId++;
      let head = 0;
      let tail = 0;
      compId[i] = id;
      bfsQ[tail++] = i;

      let minX = w;
      let maxX = -1;
      let minY = h;
      let maxY = -1;
      let count = 0;

      while (head < tail) {
        const cur = bfsQ[head++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        count++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const neighbors = [
          cx > 0 ? cur - 1 : -1,
          cx < w - 1 ? cur + 1 : -1,
          cy > 0 ? cur - w : -1,
          cy < h - 1 ? cur + w : -1,
        ];
        for (let k = 0; k < 4; k++) {
          const nb = neighbors[k];
          if (nb >= 0 && fgMask[nb] && !compId[nb]) {
            compId[nb] = id;
            bfsQ[tail++] = nb;
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const areaFrac = (bw * bh) / (w * h);
      const fillRatio = count / Math.max(1, bw * bh);
      const ar = bw / Math.max(1, bh);

      if (areaFrac < 0.08 || fillRatio < 0.52 || ar < 0.48 || ar > 2.45) continue;

      const distLand = Math.abs(ar - 1.586);
      const distPort = Math.abs(ar - 0.63);
      const arBonus = Math.max(
        Math.exp(-Math.pow(distLand / 0.36, 2)),
        0.78 * Math.exp(-Math.pow(distPort / 0.24, 2))
      );
      const cyNorm = (minY + maxY) / 2 / h;
      const posBonus = cyNorm <= 0.78 ? 1.0 : 0.78;
      const score = (0.3 + areaFrac) * (0.25 + arBonus * 1.45) * (0.45 + fillRatio) * posBonus;

      if (score > bestScore) {
        bestScore = score;
        bestComp = { id, minX, maxX, minY, maxY, bw, bh, fillRatio };
      }
    }

    if (bestComp) {
      // Ajustar 4 rectas en la zona central (20%..80%) de cada borde para ignorar esquinas redondeadas
      const { id, minX, maxX, minY, maxY, bw, bh } = bestComp;
      const topPts = [];
      const botPts = [];
      const leftPts = [];
      const rightPts = [];

      const xFrom = Math.round(minX + bw * 0.2);
      const xTo = Math.round(maxX - bw * 0.2);
      for (let x = xFrom; x <= xTo; x++) {
        for (let y = minY; y <= maxY; y++) {
          if (compId[y * w + x] === id) {
            topPts.push({ x, y });
            break;
          }
        }
        for (let y = maxY; y >= minY; y--) {
          if (compId[y * w + x] === id) {
            botPts.push({ x, y });
            break;
          }
        }
      }

      const yFrom = Math.round(minY + bh * 0.2);
      const yTo = Math.round(maxY - bh * 0.2);
      for (let y = yFrom; y <= yTo; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (compId[y * w + x] === id) {
            leftPts.push({ x, y });
            break;
          }
        }
        for (let x = maxX; x >= minX; x--) {
          if (compId[y * w + x] === id) {
            rightPts.push({ x, y });
            break;
          }
        }
      }

      const topL = fitLineTrimmed(topPts, false);
      const botL = fitLineTrimmed(botPts, false);
      const leftL = fitLineTrimmed(leftPts, true);
      const rightL = fitLineTrimmed(rightPts, true);

      let quad = null;
      let isTilted = false;

      if (topL && botL && leftL && rightL) {
        const tl = intersectHV(topL, leftL);
        const tr = intersectHV(topL, rightL);
        const br = intersectHV(botL, rightL);
        const bl = intersectHV(botL, leftL);

        if (tl && tr && br && bl) {
          const pts = [tl, tr, br, bl];
          const inBounds = pts.every(
            (p) => p.x >= -w * 0.06 && p.x <= w * 1.06 && p.y >= -h * 0.06 && p.y <= h * 1.06
          );
          const topLen = Math.hypot(tr.x - tl.x, tr.y - tl.y);
          const botLen = Math.hypot(br.x - bl.x, br.y - bl.y);
          const leftLen = Math.hypot(bl.x - tl.x, bl.y - tl.y);
          const rightLen = Math.hypot(br.x - tr.x, br.y - tr.y);

          if (inBounds && topLen > 30 && botLen > 30 && leftLen > 20 && rightLen > 20) {
            const slopeMax = Math.max(
              Math.abs(topL.m),
              Math.abs(botL.m),
              Math.abs(leftL.m),
              Math.abs(rightL.m)
            );
            const lenDiff =
              Math.max(Math.abs(topLen - botLen) / Math.max(topLen, botLen), Math.abs(leftLen - rightLen) / Math.max(leftLen, rightLen));
            isTilted = slopeMax >= 0.018 || lenDiff >= 0.035;
            if (isTilted) {
              quad = {
                tl: { x: tl.x / w, y: tl.y / h },
                tr: { x: tr.x / w, y: tr.y / h },
                br: { x: br.x / w, y: br.y / h },
                bl: { x: bl.x / w, y: bl.y / h },
              };
            }
          }
        }
      }

      // Rectángulo ajustado usando la mediana de las rectas (inmune a halos de esquina)
      const rx0 = leftL ? Math.max(0, Math.min(w - 2, leftL.m * ((minY + maxY) * 0.5) + leftL.c)) : minX;
      const rx1 = rightL ? Math.max(rx0 + 2, Math.min(w - 1, rightL.m * ((minY + maxY) * 0.5) + rightL.c)) : maxX;
      const ry0 = topL ? Math.max(0, Math.min(h - 2, topL.m * ((minX + maxX) * 0.5) + topL.c)) : minY;
      const ry1 = botL ? Math.max(ry0 + 2, Math.min(h - 1, botL.m * ((minX + maxX) * 0.5) + botL.c)) : maxY;

      const rect = {
        x: Math.max(0, rx0 / w),
        y: Math.max(0, ry0 / h),
        w: Math.min(1, Math.max(0.05, (rx1 - rx0 + 1) / w)),
        h: Math.min(1, Math.max(0.05, (ry1 - ry0 + 1) / h)),
      };

      const trimmedEnough = rect.w < 0.985 || rect.h < 0.985 || isTilted;
      return {
        rect: trimmedEnough ? rect : null,
        quad: isTilted ? quad : null,
        isTilted,
        bgColor,
        hasTransparency,
      };
    }
  }

  return {
    rect: null,
    quad: null,
    isTilted: false,
    bgColor,
    hasTransparency,
  };
}

/**
 * Detecta automáticamente el rectángulo de una tarjeta dentro de una captura
 * de pantalla o fotografía física y devuelve el recorte normalizado { x, y, w, h }
 * en el rango [0..1], o null si la imagen ya está encuadrada sin sobrante claro.
 */
export function detectarBordesTarjeta(img) {
  try {
    const geom = analizarGeometriaTarjeta(img);
    if (geom?.rect) return geom.rect;

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH || natW < 40 || natH < 40) return null;

    const maxDim = 420;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const w = Math.max(32, Math.round(natW * scale));
    const h = Math.max(32, Math.round(natH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);

    // ── ESTRATEGIA B: Fotografía física con fondo natural (mesa, escritorio, mano) ──
    const gray = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    }

    const colEdge = new Float32Array(w);
    const rowEdge = new Float32Array(h);
    const marginX = Math.max(2, Math.round(w * 0.08));
    const marginY = Math.max(2, Math.round(h * 0.08));

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const tl = gray[(y - 1) * w + (x - 1)];
        const tc = gray[(y - 1) * w + x];
        const tr = gray[(y - 1) * w + (x + 1)];
        const ml = gray[y * w + (x - 1)];
        const mr = gray[y * w + (x + 1)];
        const bl = gray[(y + 1) * w + (x - 1)];
        const bc = gray[(y + 1) * w + x];
        const br = gray[(y + 1) * w + (x + 1)];

        const gx = Math.abs(-tl + tr - 2 * ml + 2 * mr - bl + br);
        const gy = Math.abs(-tl - 2 * tc - tr + bl + 2 * bc + br);

        if (y >= marginY && y <= h - marginY) colEdge[x] += gx;
        if (x >= marginX && x <= w - marginX) rowEdge[y] += gy;
      }
    }

    const avgCol = colEdge.reduce((s, v) => s + v, 0) / Math.max(1, w);
    const avgRow = rowEdge.reduce((s, v) => s + v, 0) / Math.max(1, h);

    const findBestPeak = (arr, from, to, avg) => {
      let bestIdx = -1;
      let bestVal = avg * 1.45;
      for (let i = from; i <= to; i++) {
        const smoothed = (arr[Math.max(0, i - 1)] + arr[i] * 2 + arr[Math.min(arr.length - 1, i + 1)]) / 4;
        if (smoothed > bestVal) {
          bestVal = smoothed;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    const leftPeak = findBestPeak(colEdge, Math.round(w * 0.02), Math.round(w * 0.36), avgCol);
    const rightPeak = findBestPeak(colEdge, Math.round(w * 0.64), Math.round(w * 0.98), avgCol);
    const topPeak = findBestPeak(rowEdge, Math.round(h * 0.02), Math.round(h * 0.36), avgRow);
    const bottomPeak = findBestPeak(rowEdge, Math.round(h * 0.64), Math.round(h * 0.98), avgRow);

    if (leftPeak >= 0 && rightPeak >= 0 && topPeak >= 0 && bottomPeak >= 0) {
      const bw = rightPeak - leftPeak + 1;
      const bh = bottomPeak - topPeak + 1;
      const ar = bw / Math.max(1, bh);
      const areaFrac = (bw * bh) / (w * h);
      if (areaFrac >= 0.18 && areaFrac <= 0.95 && ar >= 0.5 && ar <= 2.25) {
        return {
          x: Math.max(0, leftPeak / w),
          y: Math.max(0, topPeak / h),
          w: Math.min(1, bw / w),
          h: Math.min(1, bh / h),
        };
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Endereza un cuadrilátero de perspectiva (quad normalizado) a un lienzo plano (outW x outH)
 * mediante homografía proyectiva con interpolación bilineal RGBA.
 */
function warpQuadToCanvas(img, quad, outW, outH) {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  // Leer imagen fuente en resolución manejable (<= 1600px) para rapidez y calidad
  const srcScale = Math.min(1, 1600 / Math.max(natW, natH));
  const sw = Math.max(2, Math.round(natW * srcScale));
  const sh = Math.max(2, Math.round(natH * srcScale));

  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = sw;
  srcCanvas.height = sh;
  const sctx = srcCanvas.getContext("2d", { willReadFrequently: true });
  sctx.clearRect(0, 0, sw, sh);
  sctx.drawImage(img, 0, 0, sw, sh);
  const srcData = sctx.getImageData(0, 0, sw, sh).data;

  const dstPts = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];
  const srcPts = [
    { x: quad.tl.x * (sw - 1), y: quad.tl.y * (sh - 1) },
    { x: quad.tr.x * (sw - 1), y: quad.tr.y * (sh - 1) },
    { x: quad.br.x * (sw - 1), y: quad.br.y * (sh - 1) },
    { x: quad.bl.x * (sw - 1), y: quad.bl.y * (sh - 1) },
  ];

  const H = computeHomography(dstPts, srcPts);
  if (!H) return null;

  const outCanvas = document.createElement("canvas");
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext("2d", { willReadFrequently: true });
  const outImg = octx.createImageData(outW, outH);
  const od = outImg.data;

  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const denom = H[6] * x + H[7] * y + H[8];
      const u = (H[0] * x + H[1] * y + H[2]) / denom;
      const v = (H[3] * x + H[4] * y + H[5]) / denom;

      const oi = (y * outW + x) * 4;
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const fx = u - x0;
      const fy = v - y0;

      const cx0 = x0 < 0 ? 0 : x0 >= sw ? sw - 1 : x0;
      const cx1 = x0 + 1 < 0 ? 0 : x0 + 1 >= sw ? sw - 1 : x0 + 1;
      const cy0 = y0 < 0 ? 0 : y0 >= sh ? sh - 1 : y0;
      const cy1 = y0 + 1 < 0 ? 0 : y0 + 1 >= sh ? sh - 1 : y0 + 1;

      const i00 = (cy0 * sw + cx0) * 4;
      const i10 = (cy0 * sw + cx1) * 4;
      const i01 = (cy1 * sw + cx0) * 4;
      const i11 = (cy1 * sw + cx1) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      od[oi] = clampByte(srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11);
      od[oi + 1] = clampByte(srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11);
      od[oi + 2] = clampByte(srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11);
      od[oi + 3] = clampByte(srcData[i00 + 3] * w00 + srcData[i10 + 3] * w10 + srcData[i01 + 3] * w01 + srcData[i11 + 3] * w11);
    }
  }

  octx.putImageData(outImg, 0, 0);
  return outCanvas;
}

/**
 * Elimina halos residuales en los 4 bordes y rellena de forma imperceptible
 * cualquier triángulo blanco, gris o transparente en las 4 esquinas redondeadas
 * extendiendo el color/textura real de la tarjeta hasta el borde completo (full-bleed).
 */
function limpiarBordesYEsquinasFullBleed(canvas, { bgColor = null, hadBackground = false } = {}) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let imgData = ctx.getImageData(0, 0, w, h);
  let d = imgData.data;

  // ── Paso 1: Micro-recorte de halos de borde (transparencia / sombra / filo blanco) ──
  const refRowColor = (y) => {
    const rs = [];
    const gs = [];
    const bs = [];
    const x0 = Math.round(w * 0.24);
    const x1 = Math.round(w * 0.76);
    const step = Math.max(1, Math.floor((x1 - x0) / 48));
    for (let x = x0; x <= x1; x += step) {
      const p = (y * w + x) * 4;
      if (d[p + 3] >= 240) {
        rs.push(d[p]);
        gs.push(d[p + 1]);
        bs.push(d[p + 2]);
      }
    }
    if (!rs.length) return { r: 255, g: 255, b: 255 };
    return { r: mediana(rs), g: mediana(gs), b: mediana(bs) };
  };

  const refColColor = (x) => {
    const rs = [];
    const gs = [];
    const bs = [];
    const y0 = Math.round(h * 0.24);
    const y1 = Math.round(h * 0.76);
    const step = Math.max(1, Math.floor((y1 - y0) / 40));
    for (let y = y0; y <= y1; y += step) {
      const p = (y * w + x) * 4;
      if (d[p + 3] >= 240) {
        rs.push(d[p]);
        gs.push(d[p + 1]);
        bs.push(d[p + 2]);
      }
    }
    if (!rs.length) return { r: 255, g: 255, b: 255 };
    return { r: mediana(rs), g: mediana(gs), b: mediana(bs) };
  };

  const rowHasFringe = (y, innerRef) => {
    const x0 = Math.round(w * 0.24);
    const x1 = Math.round(w * 0.76);
    const step = Math.max(1, Math.floor((x1 - x0) / 56));
    let bad = 0;
    let total = 0;
    for (let x = x0; x <= x1; x += step) {
      const p = (y * w + x) * 4;
      total++;
      const a = d[p + 3];
      if (a < 245) {
        bad++;
        continue;
      }
      const r = d[p];
      const g = d[p + 1];
      const b = d[p + 2];
      const distInner = colorDistRGB(r, g, b, innerRef.r, innerRef.g, innerRef.b);
      if (bgColor) {
        const distBg = colorDistRGB(r, g, b, bgColor.r, bgColor.g, bgColor.b);
        if (distBg < 34 && distInner > 20) {
          bad++;
          continue;
        }
      }
      // Filo blanco o grisáceo antialiasing sobre tarjeta de color
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (luma > 218 && sat < 24 && distInner > 26) {
        bad++;
      }
    }
    return total > 0 && bad / total >= 0.42;
  };

  const colHasFringe = (x, innerRef) => {
    const y0 = Math.round(h * 0.24);
    const y1 = Math.round(h * 0.76);
    const step = Math.max(1, Math.floor((y1 - y0) / 48));
    let bad = 0;
    let total = 0;
    for (let y = y0; y <= y1; y += step) {
      const p = (y * w + x) * 4;
      total++;
      const a = d[p + 3];
      if (a < 245) {
        bad++;
        continue;
      }
      const r = d[p];
      const g = d[p + 1];
      const b = d[p + 2];
      const distInner = colorDistRGB(r, g, b, innerRef.r, innerRef.g, innerRef.b);
      if (bgColor) {
        const distBg = colorDistRGB(r, g, b, bgColor.r, bgColor.g, bgColor.b);
        if (distBg < 34 && distInner > 20) {
          bad++;
          continue;
        }
      }
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (luma > 218 && sat < 24 && distInner > 26) {
        bad++;
      }
    }
    return total > 0 && bad / total >= 0.42;
  };

  const maxTrimY = Math.max(3, Math.round(h * 0.036));
  const maxTrimX = Math.max(3, Math.round(w * 0.036));
  const topRef = refRowColor(Math.min(h - 1, Math.round(h * 0.055)));
  const botRef = refRowColor(Math.max(0, Math.round(h * 0.945)));
  const leftRef = refColColor(Math.min(w - 1, Math.round(w * 0.055)));
  const rightRef = refColColor(Math.max(0, Math.round(w * 0.945)));

  let trimTop = 0;
  let trimBot = 0;
  let trimLeft = 0;
  let trimRight = 0;

  while (trimTop < maxTrimY && rowHasFringe(trimTop, topRef)) trimTop++;
  while (trimBot < maxTrimY && rowHasFringe(h - 1 - trimBot, botRef)) trimBot++;
  while (trimLeft < maxTrimX && colHasFringe(trimLeft, leftRef)) trimLeft++;
  while (trimRight < maxTrimX && colHasFringe(w - 1 - trimRight, rightRef)) trimRight++;

  // Si hubo recorte de fondo o algún borde tenía halo, afeitar 2px extra para bordes 100% nítidos
  const extra = hadBackground ? 2 : 0;
  if (trimTop > 0 || extra > 0) trimTop = Math.min(maxTrimY + 2, trimTop + (trimTop > 0 ? 2 : extra));
  if (trimBot > 0 || extra > 0) trimBot = Math.min(maxTrimY + 2, trimBot + (trimBot > 0 ? 2 : extra));
  if (trimLeft > 0 || extra > 0) trimLeft = Math.min(maxTrimX + 2, trimLeft + (trimLeft > 0 ? 2 : extra));
  if (trimRight > 0 || extra > 0) trimRight = Math.min(maxTrimX + 2, trimRight + (trimRight > 0 ? 2 : extra));

  if (trimTop > 0 || trimBot > 0 || trimLeft > 0 || trimRight > 0) {
    const sw = Math.max(16, w - trimLeft - trimRight);
    const sh = Math.max(16, h - trimTop - trimBot);
    const tmp = document.createElement("canvas");
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext("2d", { willReadFrequently: true });
    tctx.clearRect(0, 0, w, h);
    tctx.drawImage(canvas, trimLeft, trimTop, sw, sh, 0, 0, w, h);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(tmp, 0, 0);
    imgData = ctx.getImageData(0, 0, w, h);
    d = imgData.data;
  }

  // ── Paso 2: Extensión full-bleed en las 4 esquinas (elimina triángulos blancos/transparentes) ──
  const cornerSize = Math.max(24, Math.round(Math.min(w, h) * 0.16));
  const corners = [
    { name: "tl", vx: 0, vy: 0, dx: 1, dy: 1 },
    { name: "tr", vx: w - 1, vy: 0, dx: -1, dy: 1 },
    { name: "bl", vx: 0, vy: h - 1, dx: 1, dy: -1 },
    { name: "br", vx: w - 1, vy: h - 1, dx: -1, dy: -1 },
  ];

  let anyCornerFixed = false;

  for (const c of corners) {
    // Muestrear el color real del interior de la tarjeta justo detrás del arco de la esquina
    const inRs = [];
    const inGs = [];
    const inBs = [];
    for (let ang = 0.25; ang <= Math.PI / 2 - 0.25; ang += 0.12) {
      for (const radFrac of [0.85, 1.0, 1.12]) {
        const px = Math.round(c.vx + c.dx * Math.cos(ang) * cornerSize * radFrac);
        const py = Math.round(c.vy + c.dy * Math.sin(ang) * cornerSize * radFrac);
        if (px < 0 || px >= w || py < 0 || py >= h) continue;
        const p = (py * w + px) * 4;
        if (d[p + 3] >= 245) {
          inRs.push(d[p]);
          inGs.push(d[p + 1]);
          inBs.push(d[p + 2]);
        }
      }
    }
    if (inRs.length < 4) continue;
    const inR = mediana(inRs);
    const inG = mediana(inGs);
    const inB = mediana(inBs);

    // Inspeccionar el vértice de la esquina (3x3 alrededor del vértice)
    const vp = (c.vy * w + c.vx) * 4;
    const va = d[vp + 3];
    const vr = d[vp];
    const vg = d[vp + 1];
    const vb = d[vp + 2];

    const distVertexToInner = colorDistRGB(vr, vg, vb, inR, inG, inB);
    const vertexLuma = 0.299 * vr + 0.587 * vg + 0.114 * vb;
    const vertexSat = Math.max(vr, vg, vb) - Math.min(vr, vg, vb);
    const looksTransparent = va < 248;
    const looksNearBg = bgColor && colorDistRGB(vr, vg, vb, bgColor.r, bgColor.g, bgColor.b) <= 58;
    const looksWhiteOrGrayBackdrop = vertexLuma >= 190 && vertexSat <= 32;
    const looksFlatDarkBackdrop = vertexLuma <= 24 && vertexSat <= 14 && distVertexToInner > 38;

    const needsFix =
      looksTransparent ||
      (distVertexToInner >= 20 && (looksNearBg || looksWhiteOrGrayBackdrop || looksFlatDarkBackdrop));

    if (!needsFix) continue;

    // Flood-fill acotado dentro de la caja cornerSize x cornerSize partiendo SOLO del vértice
    const sz = cornerSize;
    const mask = new Uint8Array(sz * sz);
    const q = new Int32Array(sz * sz);
    let qH = 0;
    let qT = 0;

    const toGlobal = (lx, ly) => ({
      gx: c.vx + c.dx * lx,
      gy: c.vy + c.dy * ly,
    });

    const isCornerBackdrop = (lx, ly) => {
      // No cruzar más allá del arco exterior (máximo radio ~0.95*sz)
      if (lx + ly > sz * 1.15) return false;
      const { gx, gy } = toGlobal(lx, ly);
      const p = (gy * w + gx) * 4;
      const a = d[p + 3];
      if (a < 248) return true;
      const r = d[p];
      const g = d[p + 1];
      const b = d[p + 2];
      const dVertex = colorDistRGB(r, g, b, vr, vg, vb);
      const dInner = colorDistRGB(r, g, b, inR, inG, inB);
      if (dVertex <= 28 && dInner > 16) return true;
      // Zona de transición antialiasing / sombra suave más cerca del fondo que de la tarjeta
      if (dVertex < dInner * 0.92 && dInner > 18) return true;
      if (bgColor && colorDistRGB(r, g, b, bgColor.r, bgColor.g, bgColor.b) <= 44 && dInner > 18) return true;
      return false;
    };

    mask[0] = 1;
    q[qT++] = 0;
    let maskedCount = 0;

    while (qH < qT) {
      const cur = q[qH++];
      const lx = cur % sz;
      const ly = (cur - lx) / sz;
      maskedCount++;

      const nbs = [
        [lx + 1, ly],
        [lx - 1, ly],
        [lx, ly + 1],
        [lx, ly - 1],
      ];
      for (let k = 0; k < 4; k++) {
        const nx = nbs[k][0];
        const ny = nbs[k][1];
        if (nx < 0 || ny < 0 || nx >= sz || ny >= sz) continue;
        const nIdx = ny * sz + nx;
        if (mask[nIdx]) continue;
        if (isCornerBackdrop(nx, ny)) {
          mask[nIdx] = 1;
          q[qT++] = nIdx;
        }
      }
    }

    // Evitar rellenar demasiado si fuera un diseño legítimo en la esquina (> 55% de la caja)
    if (maskedCount < 2 || maskedCount > sz * sz * 0.55) continue;

    // Dilatar la máscara 2px para absorber completamente el halo antialiasing de la curva
    const dilated = new Uint8Array(mask);
    for (let pass = 0; pass < 2; pass++) {
      const prev = new Uint8Array(dilated);
      for (let ly = 0; ly < sz; ly++) {
        for (let lx = 0; lx < sz; lx++) {
          if (prev[ly * sz + lx]) continue;
          if (
            (lx > 0 && prev[ly * sz + lx - 1]) ||
            (lx < sz - 1 && prev[ly * sz + lx + 1]) ||
            (ly > 0 && prev[(ly - 1) * sz + lx]) ||
            (ly < sz - 1 && prev[(ly + 1) * sz + lx])
          ) {
            dilated[ly * sz + lx] = 1;
          }
        }
      }
    }

    // Rellenar cada pixel enmascarado extendiendo radialmente desde el borde interior sano
    for (let ly = 0; ly < sz; ly++) {
      for (let lx = 0; lx < sz; lx++) {
        if (!dilated[ly * sz + lx]) continue;
        // Dirección radial hacia adentro de la tarjeta
        const dirX = Math.max(0.25, sz - lx);
        const dirY = Math.max(0.25, sz - ly);
        const len = Math.hypot(dirX, dirY);
        const ux = dirX / len;
        const uy = dirY / len;

        let foundX = -1;
        let foundY = -1;
        for (let step = 1; step <= sz * 1.4; step++) {
          const sx = Math.round(lx + ux * step);
          const sy = Math.round(ly + uy * step);
          if (sx >= sz || sy >= sz) {
            foundX = Math.min(w - 1, Math.max(0, c.vx + c.dx * sx));
            foundY = Math.min(h - 1, Math.max(0, c.vy + c.dy * sy));
            break;
          }
          if (!dilated[sy * sz + sx]) {
            // Avanzar 2px adicionales dentro del área sana para evitar cualquier halo residual
            const safeX = Math.min(w - 1, Math.max(0, c.vx + c.dx * Math.round(sx + ux * 2)));
            const safeY = Math.min(h - 1, Math.max(0, c.vy + c.dy * Math.round(sy + uy * 2)));
            foundX = safeX;
            foundY = safeY;
            break;
          }
        }

        const { gx, gy } = toGlobal(lx, ly);
        const dstP = (gy * w + gx) * 4;
        if (foundX >= 0 && foundY >= 0) {
          // Promedio suave tangencial (3 muestras) para conservar gradientes sin bandas
          let sr = 0;
          let sg = 0;
          let sb = 0;
          let cnt = 0;
          const tx = -uy;
          const ty = ux;
          for (const off of [-2, 0, 2]) {
            const sampleX = Math.min(w - 1, Math.max(0, Math.round(foundX + c.dx * tx * off)));
            const sampleY = Math.min(h - 1, Math.max(0, Math.round(foundY + c.dy * ty * off)));
            const sp = (sampleY * w + sampleX) * 4;
            if (d[sp + 3] >= 245) {
              sr += d[sp];
              sg += d[sp + 1];
              sb += d[sp + 2];
              cnt++;
            }
          }
          if (cnt > 0) {
            d[dstP] = clampByte(sr / cnt);
            d[dstP + 1] = clampByte(sg / cnt);
            d[dstP + 2] = clampByte(sb / cnt);
            d[dstP + 3] = 255;
            anyCornerFixed = true;
            continue;
          }
        }
        d[dstP] = clampByte(inR);
        d[dstP + 1] = clampByte(inG);
        d[dstP + 2] = clampByte(inB);
        d[dstP + 3] = 255;
        anyCornerFixed = true;
      }
    }
  }

  // ── Paso 3: Sellar cualquier pixel residual con alpha < 255 (evitar blanco en JPEG) ──
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    if (d[p + 3] < 255) {
      d[p + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return { canvas, esquinasLimpias: anyCornerFixed || trimTop > 0 || trimBot > 0 || trimLeft > 0 || trimRight > 0 };
}

/**
 * Aplica un acabado digital fiel al original: normaliza suavemente el contraste
 * solo si la captura parece una fotografía apagada/lavada y realza la nitidez
 * de logos, chip y tipografía sin alterar los colores corporativos del banco.
 */
function aplicarAcabadoDigitalTarjeta(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Analizar histograma de luminancia en el interior (evitando 5% exterior)
  const hist = new Uint32Array(256);
  let total = 0;
  const x0 = Math.round(w * 0.05);
  const x1 = Math.round(w * 0.95);
  const y0 = Math.round(h * 0.05);
  const y1 = Math.round(h * 0.95);

  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const p = (y * w + x) * 4;
      const lum = clampByte(0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]);
      hist[lum]++;
      total++;
    }
  }

  let acc = 0;
  let p02 = 0;
  let p98 = 255;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= total * 0.02) {
      p02 = i;
      break;
    }
  }
  acc = 0;
  for (let i = 255; i >= 0; i--) {
    acc += hist[i];
    if (acc >= total * 0.02) {
      p98 = i;
      break;
    }
  }

  const range = Math.max(1, p98 - p02);
  const looksLikePhoto = range < 218 || p02 > 18 || p98 < 238;

  if (looksLikePhoto) {
    // Ajuste suave (máximo 55% de corrección hacia el rango completo para respetar tarjetas mate/pastel)
    const targetLow = Math.max(0, p02 - Math.min(18, Math.round(p02 * 0.45)));
    const targetHigh = Math.min(255, p98 + Math.min(16, Math.round((255 - p98) * 0.45)));
    const span = Math.max(40, targetHigh - targetLow);
    const scale = 255 / span;

    // Vibrance sutil (+8% solo en tonos medios)
    const satBoost = 1.08;

    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      let r = (d[p] - targetLow) * scale;
      let g = (d[p + 1] - targetLow) * scale;
      let b = (d[p + 2] - targetLow) * scale;

      const avg = (r + g + b) / 3;
      r = avg + (r - avg) * satBoost;
      g = avg + (g - avg) * satBoost;
      b = avg + (b - avg) * satBoost;

      d[p] = clampByte(r);
      d[p + 1] = clampByte(g);
      d[p + 2] = clampByte(b);
    }
  }

  // Máscara de enfoque (Unsharp Mask) sutil para chip, números y logo del banco
  const amount = looksLikePhoto ? 0.24 : 0.11;
  const copy = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = (y * w + x) * 4;
      const pL = p - 4;
      const pR = p + 4;
      const pT = p - w * 4;
      const pB = p + w * 4;
      for (let ch = 0; ch < 3; ch++) {
        const blur = (copy[p + ch] * 4 + copy[pL + ch] + copy[pR + ch] + copy[pT + ch] + copy[pB + ch]) / 8;
        const diff = copy[p + ch] - blur;
        if (Math.abs(diff) > 3) {
          d[p + ch] = clampByte(copy[p + ch] + diff * amount);
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function exportarCanvasTarjetaJpeg(canvas, { maxBytes = 200000 } = {}) {
  let dataUrl = canvas.toDataURL("image/jpeg", 0.92);
  const calidades = [0.86, 0.78, 0.70, 0.62, 0.52];
  for (const q of calidades) {
    if (dataUrl.length <= maxBytes) break;
    dataUrl = canvas.toDataURL("image/jpeg", q);
  }

  if (dataUrl.length > maxBytes) {
    const c2 = document.createElement("canvas");
    c2.width = Math.max(1, Math.round(canvas.width * 0.78));
    c2.height = Math.max(1, Math.round(canvas.height * 0.78));
    const ctx2 = c2.getContext("2d");
    ctx2.drawImage(canvas, 0, 0, c2.width, c2.height);
    dataUrl = c2.toDataURL("image/jpeg", 0.74);
  }
  return dataUrl;
}

/**
 * Digitaliza una imagen de tarjeta subida desde la app (File, Blob o URL):
 *  - Detecta bordes y elimina cualquier fondo blanco, gris, transparente o sombra exterior.
 *  - Endereza automáticamente fotos inclinadas mediante homografía proyectiva.
 *  - Extiende el arte real hasta las 4 esquinas (full-bleed) para que los bordes redondeados
 *    de la tarjeta se vean limpios y originales, sin esquinas blancas.
 *  - Aplica un acabado digital nítido respetando los colores originales de la tarjeta.
 */
export async function digitalizarImagenTarjeta(
  source,
  {
    cropRect = null,
    autoRecortar = true,
    acabadoDigital = true,
    maxWidth = 1015,
    maxBytes = 205000,
  } = {}
) {
  let originalUrl = "";
  if (typeof source === "string") {
    originalUrl = source;
  } else {
    originalUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("No se pudo leer la imagen seleccionada."));
      reader.readAsDataURL(source);
    });
  }

  const img = await cargarImagen(originalUrl);
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  const geom = !cropRect && autoRecortar ? analizarGeometriaTarjeta(img) : null;
  let usedRect = cropRect || geom?.rect || (!cropRect && autoRecortar ? detectarBordesTarjeta(img) : null);
  let perspectivaCorregida = false;
  let workCanvas = null;

  // 1. Si hay perspectiva inclinada y no hay recorte manual, enderezar con homografía
  if (!cropRect && geom?.isTilted && geom?.quad) {
    const q = geom.quad;
    const topLen = Math.hypot((q.tr.x - q.tl.x) * natW, (q.tr.y - q.tl.y) * natH);
    const leftLen = Math.hypot((q.bl.x - q.tl.x) * natW, (q.bl.y - q.tl.y) * natH);
    const isPortraitCard = leftLen > topLen * 1.18;
    const outW = isPortraitCard ? Math.round(maxWidth / 1.586) : maxWidth;
    const outH = isPortraitCard ? maxWidth : Math.round(maxWidth / 1.586);
    const warped = warpQuadToCanvas(img, q, outW, outH);
    if (warped) {
      workCanvas = warped;
      perspectivaCorregida = true;
    }
  }

  // 2. Si no hubo warp proyectivo, recortar limpio manteniendo proporción natural (sin pintar fondo blanco)
  if (!workCanvas) {
    const sx = usedRect ? Math.max(0, Math.round(usedRect.x * natW)) : 0;
    const sy = usedRect ? Math.max(0, Math.round(usedRect.y * natH)) : 0;
    const sw = usedRect ? Math.max(24, Math.min(natW - sx, Math.round(usedRect.w * natW))) : natW;
    const sh = usedRect ? Math.max(24, Math.min(natH - sy, Math.round(usedRect.h * natH))) : natH;

    // Si la tarjeta es horizontal y muy cercana a CR80 (1.42..1.76), ajustar suavemente a proporción CR80 exacta
    const ar = sw / Math.max(1, sh);
    let outW;
    let outH;
    let drawSx = sx;
    let drawSy = sy;
    let drawSw = sw;
    let drawSh = sh;

    if (ar >= 1.38 && ar <= 1.82) {
      const targetAr = 1.586;
      outW = Math.min(maxWidth, Math.max(640, Math.round(sw)));
      outH = Math.round(outW / targetAr);
      // Center-cover suave sin deformar círculos ni logos
      if (ar > targetAr * 1.015) {
        const idealSw = Math.round(sh * targetAr);
        drawSx = sx + Math.round((sw - idealSw) / 2);
        drawSw = idealSw;
      } else if (ar < targetAr / 1.015) {
        const idealSh = Math.round(sw / targetAr);
        drawSy = sy + Math.round((sh - idealSh) / 2);
        drawSh = idealSh;
      }
    } else {
      const sc = sw > maxWidth ? maxWidth / sw : 1;
      outW = Math.max(1, Math.round(sw * sc));
      outH = Math.max(1, Math.round(sh * sc));
    }

    workCanvas = document.createElement("canvas");
    workCanvas.width = outW;
    workCanvas.height = outH;
    const wctx = workCanvas.getContext("2d", { willReadFrequently: true });
    wctx.clearRect(0, 0, outW, outH);
    wctx.drawImage(img, drawSx, drawSy, drawSw, drawSh, 0, 0, outW, outH);
  }

  // 3. Limpieza full-bleed de bordes y esquinas (cero fondo blanco / cero esquinas blancas)
  const { esquinasLimpias } = limpiarBordesYEsquinasFullBleed(workCanvas, {
    bgColor: geom?.bgColor || null,
    hadBackground: Boolean(usedRect || geom?.hasTransparency || perspectivaCorregida),
  });

  // 4. Acabado digital fiel al original
  if (acabadoDigital) {
    aplicarAcabadoDigitalTarjeta(workCanvas);
  }

  const dataUrl = exportarCanvasTarjetaJpeg(workCanvas, { maxBytes });

  return {
    dataUrl,
    originalUrl,
    cropRect: usedRect,
    autoRecortado: Boolean(usedRect || perspectivaCorregida || esquinasLimpias),
    perspectivaCorregida,
    esquinasLimpias,
    acabadoDigital,
  };
}

/**
 * Aplica un recorte normalizado { x, y, w, h } (en [0..1]) a una imagen y
 * devuelve una JPEG data URL comprimida lista para guardar.
 * Cuando limpiarBordes=true (por defecto), también elimina cualquier borde blanco
 * o esquina redondeada con fondo blanco/transparente.
 */
export async function aplicarRecorteImagenTarjeta(
  imageUrl,
  cropRect = null,
  { maxWidth = 960, maxBytes = 175000, limpiarBordes = true, acabadoDigital = false } = {}
) {
  const img = await cargarImagen(imageUrl);
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  const sx = cropRect ? Math.max(0, Math.round(cropRect.x * natW)) : 0;
  const sy = cropRect ? Math.max(0, Math.round(cropRect.y * natH)) : 0;
  const sw = cropRect
    ? Math.max(20, Math.min(natW - sx, Math.round(cropRect.w * natW)))
    : natW;
  const sh = cropRect
    ? Math.max(20, Math.min(natH - sy, Math.round(cropRect.h * natH)))
    : natH;

  const scale = sw > maxWidth ? maxWidth / sw : 1;
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.clearRect(0, 0, outW, outH);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

  if (limpiarBordes) {
    limpiarBordesYEsquinasFullBleed(canvas, { hadBackground: false });
  }
  if (acabadoDigital) {
    aplicarAcabadoDigitalTarjeta(canvas);
  }

  return exportarCanvasTarjetaJpeg(canvas, { maxBytes });
}

/**
 * Lee una imagen (File o Blob), detecta automáticamente los bordes de la tarjeta
 * para quitar el sobrante (capturas o fotos físicas) y la comprime a JPEG data URL.
 */
export async function comprimirImagenTarjeta(
  file,
  { maxWidth = 960, maxBytes = 175000, autoRecortar = true, acabadoDigital = false } = {}
) {
  return digitalizarImagenTarjeta(file, {
    autoRecortar,
    acabadoDigital,
    maxWidth,
    maxBytes,
  });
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
      const img = await cargarImagen(imageUrl);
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
