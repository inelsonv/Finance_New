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

function cargarImagen(src) {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("El archivo no parece ser una imagen válida."));
    el.src = src;
  });
}

function mediana(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * Detecta automáticamente el rectángulo de una tarjeta dentro de una captura
 * de pantalla o fotografía física y devuelve el recorte normalizado { x, y, w, h }
 * en el rango [0..1], o null si la imagen ya está encuadrada sin sobrante claro.
 */
export function detectarBordesTarjeta(img) {
  try {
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

    // 1. Evaluar uniformidad del borde exterior (capturas de pantalla / fondos planos)
    const borderR = [];
    const borderG = [];
    const borderB = [];
    const sampleBorder = (x, y) => {
      const i = (y * w + x) * 4;
      borderR.push(data[i]);
      borderG.push(data[i + 1]);
      borderB.push(data[i + 2]);
    };
    const stepX = Math.max(1, Math.floor(w / 60));
    const stepY = Math.max(1, Math.floor(h / 60));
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

    const bgR = mediana(borderR);
    const bgG = mediana(borderG);
    const bgB = mediana(borderB);

    let uniformCount = 0;
    for (let k = 0; k < borderR.length; k++) {
      const d =
        Math.abs(borderR[k] - bgR) +
        Math.abs(borderG[k] - bgG) +
        Math.abs(borderB[k] - bgB);
      if (d <= 24) uniformCount++;
    }
    const uniformFrac = borderR.length > 0 ? uniformCount / borderR.length : 0;

    // ── ESTRATEGIA A: Fondo uniforme / captura de app (como Bravísima) ──
    if (uniformFrac >= 0.58) {
      const rowLeft = new Int32Array(h);
      const rowRight = new Int32Array(h);
      const rowCount = new Int32Array(h);
      const rowDeltaSum = new Float32Array(h);
      const fgMask = new Uint8Array(w * h);

      // Umbral sensible (delta > 5) para capturar sombras suaves de tarjetas blancas
      for (let y = 0; y < h; y++) {
        let left = w;
        let right = -1;
        let cnt = 0;
        let dSum = 0;
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          const delta =
            Math.abs(data[idx] - bgR) +
            Math.abs(data[idx + 1] - bgG) +
            Math.abs(data[idx + 2] - bgB);
          if (delta > 5) {
            fgMask[y * w + x] = 1;
            if (x < left) left = x;
            if (x > right) right = x;
            cnt++;
            dSum += delta;
          }
        }
        rowLeft[y] = left;
        rowRight[y] = right;
        rowCount[y] = cnt;
        rowDeltaSum[y] = dSum;
      }

      // Agrupar filas en bandas horizontales con ancho significativo de tarjeta (>= 32% del ancho)
      const bands = [];
      let inBand = false;
      let startY = 0;
      let gap = 0;
      const minSpan = Math.max(20, Math.round(w * 0.32));
      const minCnt = Math.max(4, Math.round(w * 0.03));

      for (let y = 0; y < h; y++) {
        const span = rowRight[y] >= rowLeft[y] ? rowRight[y] - rowLeft[y] + 1 : 0;
        const active = span >= minSpan && rowCount[y] >= minCnt;
        if (active) {
          if (!inBand) {
            inBand = true;
            startY = y;
          }
          gap = 0;
        } else if (inBand) {
          gap++;
          if (gap > 3) {
            bands.push({ y0: startY, y1: y - gap });
            inBand = false;
            gap = 0;
          }
        }
      }
      if (inBand) {
        bands.push({ y0: startY, y1: h - 1 - gap });
      }

      let bestCandidate = null;
      let bestScore = -1;

      for (const b of bands) {
        const bandH = b.y1 - b.y0 + 1;
        if (bandH < h * 0.12) continue;

        // Calcular límites horizontales robustos (percentil 12% / 88% para ignorar esquinas redondeadas o artefactos)
        const lefts = [];
        const rights = [];
        for (let y = b.y0; y <= b.y1; y++) {
          if (rowRight[y] > rowLeft[y] && rowRight[y] - rowLeft[y] + 1 >= minSpan) {
            lefts.push(rowLeft[y]);
            rights.push(rowRight[y]);
          }
        }
        if (lefts.length < 6) continue;
        lefts.sort((a, b2) => a - b2);
        rights.sort((a, b2) => a - b2);
        let x0 = lefts[Math.floor(lefts.length * 0.12)];
        let x1 = rights[Math.floor(rights.length * 0.88)];
        let y0 = b.y0;
        let y1 = b.y1;

        // Recortar hacia adentro el halo difuso de la sombra exterior (drop shadow)
        const maxTrimX = Math.max(2, Math.round((x1 - x0) * 0.045));
        const maxTrimY = Math.max(2, Math.round((y1 - y0) * 0.055));

        const meanRowDelta = (y, lx, rx) => {
          let sum = 0;
          let n = 0;
          const margin = Math.max(2, Math.round((rx - lx) * 0.12));
          for (let x = lx + margin; x <= rx - margin; x++) {
            const idx = (y * w + x) * 4;
            sum +=
              Math.abs(data[idx] - bgR) +
              Math.abs(data[idx + 1] - bgG) +
              Math.abs(data[idx + 2] - bgB);
            n++;
          }
          return n > 0 ? sum / n : 0;
        };

        const meanColDelta = (x, ty, by) => {
          let sum = 0;
          let n = 0;
          const margin = Math.max(2, Math.round((by - ty) * 0.12));
          for (let y = ty + margin; y <= by - margin; y++) {
            const idx = (y * w + x) * 4;
            sum +=
              Math.abs(data[idx] - bgR) +
              Math.abs(data[idx + 1] - bgG) +
              Math.abs(data[idx + 2] - bgB);
            n++;
          }
          return n > 0 ? sum / n : 0;
        };

        // Top: avanzar mientras la fila sea solo sombra muy tenue
        for (let step = 0; step < maxTrimY && y0 < y1 - 10; step++) {
          const dNow = meanRowDelta(y0, x0, x1);
          const dNext = meanRowDelta(y0 + 1, x0, x1);
          if (dNow < 13 && dNext >= dNow) y0++;
          else break;
        }
        // Bottom
        for (let step = 0; step < maxTrimY && y1 > y0 + 10; step++) {
          const dNow = meanRowDelta(y1, x0, x1);
          const dPrev = meanRowDelta(y1 - 1, x0, x1);
          if (dNow < 15 && dPrev >= dNow) y1--;
          else break;
        }
        // Left
        for (let step = 0; step < maxTrimX && x0 < x1 - 10; step++) {
          const dNow = meanColDelta(x0, y0, y1);
          const dNext = meanColDelta(x0 + 1, y0, y1);
          if (dNow < 13 && dNext >= dNow) x0++;
          else break;
        }
        // Right
        for (let step = 0; step < maxTrimX && x1 > x0 + 10; step++) {
          const dNow = meanColDelta(x1, y0, y1);
          const dPrev = meanColDelta(x1 - 1, y0, y1);
          if (dNow < 13 && dPrev >= dNow) x1--;
          else break;
        }

        const bw = x1 - x0 + 1;
        const bh = y1 - y0 + 1;
        const areaFrac = (bw * bh) / (w * h);
        const ar = bw / Math.max(1, bh);

        if (areaFrac < 0.08 || ar < 0.45 || ar > 2.55) continue;

        // Bonificar proporción de tarjeta estándar CR80 (1.586:1 o vertical 0.63:1)
        const distLandscape = Math.abs(ar - 1.586);
        const distPortrait = Math.abs(ar - 0.63);
        const arBonus = Math.max(
          Math.exp(-Math.pow(distLandscape / 0.42, 2)),
          0.82 * Math.exp(-Math.pow(distPortrait / 0.25, 2))
        );
        // En capturas completas de app, la tarjeta suele estar en la mitad superior/central
        const cy = (y0 + y1) / 2 / h;
        const posBonus = cy <= 0.72 ? 1.0 : 0.75;
        const score = (0.35 + areaFrac) * (0.25 + arBonus * 1.4) * posBonus;

        if (score > bestScore) {
          bestScore = score;
          bestCandidate = { x0, y0, x1, y1 };
        }
      }

      if (bestCandidate) {
        const cw = (bestCandidate.x1 - bestCandidate.x0 + 1) / w;
        const ch = (bestCandidate.y1 - bestCandidate.y0 + 1) / h;
        // Solo recortar si efectivamente elimina al menos ~2.5% de sobrante
        if (cw < 0.975 || ch < 0.975) {
          return {
            x: Math.max(0, bestCandidate.x0 / w),
            y: Math.max(0, bestCandidate.y0 / h),
            w: Math.min(1, cw),
            h: Math.min(1, ch),
          };
        }
        return null;
      }
    }

    // ── ESTRATEGIA B: Fotografía física con fondo natural (mesa, escritorio, mano) ──
    const gray = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    }

    // Proyecciones Sobel de bordes horizontales (Gy) y verticales (Gx)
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
 * Aplica un recorte normalizado { x, y, w, h } (en [0..1]) a una imagen y
 * devuelve una JPEG data URL comprimida lista para guardar.
 */
export async function aplicarRecorteImagenTarjeta(
  imageUrl,
  cropRect = null,
  { maxWidth = 960, maxBytes = 175000 } = {}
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
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

  let dataUrl = canvas.toDataURL("image/jpeg", 0.86);
  const calidades = [0.76, 0.66, 0.56, 0.45];
  for (const q of calidades) {
    if (dataUrl.length <= maxBytes) break;
    dataUrl = canvas.toDataURL("image/jpeg", q);
  }

  if (dataUrl.length > maxBytes) {
    const c2 = document.createElement("canvas");
    c2.width = Math.max(1, Math.round(outW * 0.74));
    c2.height = Math.max(1, Math.round(outH * 0.74));
    const ctx2 = c2.getContext("2d");
    ctx2.fillStyle = "#ffffff";
    ctx2.fillRect(0, 0, c2.width, c2.height);
    ctx2.drawImage(canvas, 0, 0, c2.width, c2.height);
    dataUrl = c2.toDataURL("image/jpeg", 0.68);
  }

  return dataUrl;
}

/**
 * Lee una imagen (File o Blob), detecta automáticamente los bordes de la tarjeta
 * para quitar el sobrante (capturas o fotos físicas) y la comprime a JPEG data URL.
 */
export async function comprimirImagenTarjeta(
  file,
  { maxWidth = 960, maxBytes = 175000, autoRecortar = true } = {}
) {
  const originalUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen seleccionada."));
    reader.readAsDataURL(file);
  });

  const img = await cargarImagen(originalUrl);
  const cropRect = autoRecortar ? detectarBordesTarjeta(img) : null;
  const dataUrl = await aplicarRecorteImagenTarjeta(originalUrl, cropRect, { maxWidth, maxBytes });

  return {
    dataUrl,
    originalUrl,
    cropRect,
    autoRecortado: Boolean(cropRect),
  };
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
