// Utilidades seguras del lado servidor para extraer, validar, redimensionar y guardar
// imágenes de productos del catálogo en Firebase Storage (bucket propio de SmartFinance).

const dns = require("dns");
const net = require("net");
const sharp = require("sharp");

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB estricto
const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MB para páginas de referencia
const MAX_REDIRECTS = 5;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_IMAGE_DIM = 1000; // Mismo tamaño máximo que src/lib/imagenUpload.js
const MAX_PNG_BYTES = 700 * 1024; // Mismo umbral PNG->JPEG que src/lib/imagenUpload.js
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const GENERIC_IMAGE_PATTERNS = [
  /(?:^|[/._-])(logo|logos|favicon|icon|icons|sprite|sprites|placeholder|no[-_]?image|default[-_]?image|default[-_]?og|og[-_]?default|og[-_]?image[-_]?default|site[-_]?logo|brand[-_]?logo|share[-_]?default|social[-_]?share|banner[-_]?default|avatar|blank|spacer|pixel|loading|spinner)(?:[./_-]|$)/i,
  /\.svg(?:[?#]|$)/i,
  /\.ico(?:[?#]|$)/i,
  /^data:/i,
];

function isPrivateIpv4(ip) {
  const parts = String(ip).split(".").map((n) => parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8 (this network)
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a === 198 && b === 51 && parts[2] === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // Multicast & reserved (224.0.0.0+)
  return false;
}

function isPrivateIp(rawIp) {
  const ip = String(rawIp || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!ip) return true;
  const ipVersion = net.isIP(ip);
  if (ipVersion === 4) {
    return isPrivateIpv4(ip);
  }
  if (ipVersion === 6) {
    if (ip === "::" || ip === "::1") return true;
    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 o ::ffff:7f00:1)
    if (ip.startsWith("::ffff:")) {
      const rest = ip.slice(7);
      if (net.isIP(rest) === 4) return isPrivateIpv4(rest);
      const hexParts = rest.split(":");
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (Number.isInteger(hi) && Number.isInteger(lo)) {
          const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
          return isPrivateIpv4(ipv4);
        }
      }
      return true;
    }
    // fc00::/7 (Unique Local Address), fe80::/10 (Link-Local), ff00::/8 (Multicast), fec0::/10 (Site-Local)
    if (/^(fc|fd|fe[89ab]|fec|fed|fee|fef|ff)/i.test(ip)) return true;
    return false;
  }
  return true;
}

async function assertSafePublicHttpsUrl(rawUrl, { lookupFn = dns.promises.lookup } = {}) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch {
    throw new Error("El enlace proporcionado no es una URL válida.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Solo se permiten enlaces seguros con protocolo https://.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("No se permiten credenciales incrustadas en la URL.");
  }
  if (parsed.port && parsed.port !== "443") {
    throw new Error("No se permiten puertos personalizados en la URL.");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname === "metadata.google.internal"
  ) {
    throw new Error("Enlace rechazado por seguridad: apunta a una dirección interna o privada.");
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateIp(hostname)) {
      throw new Error("Enlace rechazado por seguridad: apunta a una dirección IP interna o privada.");
    }
    return parsed.href;
  }

  let resolved;
  try {
    resolved = await lookupFn(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error(`No se pudo resolver el dominio "${hostname}".`);
  }

  const list = Array.isArray(resolved) ? resolved : resolved ? [resolved] : [];
  if (list.length === 0) {
    throw new Error(`El dominio "${hostname}" no resolvió ninguna dirección IP pública.`);
  }
  for (const entry of list) {
    if (isPrivateIp(entry.address)) {
      throw new Error("Enlace rechazado por seguridad: el dominio resuelve a una dirección interna o privada.");
    }
  }

  return parsed.href;
}

async function readStreamWithLimit(response, maxBytes, label = "archivo") {
  const contentLengthHeader = response.headers?.get?.("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error(`El ${label} supera el tamaño máximo permitido de ${Math.round(maxBytes / (1024 * 1024))} MB.`);
    }
  }

  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const buf = Buffer.from(value);
        total += buf.length;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error(`El ${label} supera el tamaño máximo permitido de ${Math.round(maxBytes / (1024 * 1024))} MB.`);
        }
        chunks.push(buf);
      }
    } finally {
      reader.releaseLock?.();
    }
    return Buffer.concat(chunks, total);
  }

  const arr = await response.arrayBuffer();
  const buf = Buffer.from(arr);
  if (buf.length > maxBytes) {
    throw new Error(`El ${label} supera el tamaño máximo permitido de ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }
  return buf;
}

async function safeFetchHttps(
  rawUrl,
  {
    maxBytes = MAX_IMAGE_BYTES,
    timeoutMs = FETCH_TIMEOUT_MS,
    accept = "*/*",
    label = "archivo",
    fetchFn = global.fetch,
    lookupFn = dns.promises.lookup,
  } = {}
) {
  let currentUrl = await assertSafePublicHttpsUrl(rawUrl, { lookupFn });

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchFn(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: accept,
          "Accept-Language": "es-DO,es;q=0.9,en;q=0.8",
        },
      });
    } catch (err) {
      if (err?.name === "AbortError") {
        throw new Error(`La descarga superó el tiempo límite (${Math.round(timeoutMs / 1000)} segundos).`);
      }
      throw new Error(`No se pudo conectar con el servidor de origen: ${err?.message || "error de red"}.`);
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers?.get?.("location");
      if (!location) {
        throw new Error(`Redirección incompleta (HTTP ${response.status}).`);
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error("Demasiadas redirecciones al intentar descargar el recurso.");
      }
      let nextUrl;
      try {
        nextUrl = new URL(location, currentUrl).href;
      } catch {
        throw new Error("La redirección apunta a una URL inválida.");
      }
      currentUrl = await assertSafePublicHttpsUrl(nextUrl, { lookupFn });
      continue;
    }

    if (!response.ok) {
      throw new Error(`El servidor de origen respondió HTTP ${response.status}.`);
    }

    const buffer = await readStreamWithLimit(response, maxBytes, label);
    const contentType = String(response.headers?.get?.("content-type") || "").split(";")[0].trim().toLowerCase();
    return { buffer, contentType, finalUrl: currentUrl };
  }

  throw new Error("Demasiadas redirecciones al descargar el recurso.");
}

function detectAllowedImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "png";
  }
  // WebP: RIFF....WEBP
  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

function isLikelyGenericOrLogoImage(urlStr, pageUrl = "") {
  const raw = String(urlStr || "").trim();
  if (!raw) return true;
  if (GENERIC_IMAGE_PATTERNS.some((re) => re.test(raw))) return true;
  try {
    const parsed = new URL(raw, pageUrl || undefined);
    const pathLower = `${parsed.pathname}${parsed.search}`.toLowerCase();
    if (GENERIC_IMAGE_PATTERNS.some((re) => re.test(pathLower))) return true;
    // Filtrar imágenes genéricas de redes / sitio raíz sin ruta de producto
    if (/supermercadosrd\.com/i.test(parsed.hostname) && /^\/?(og|social|logo|images\/logo|assets\/logo)/i.test(parsed.pathname)) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

function extractImageUrlsFromJsonLdValue(val) {
  const urls = [];
  if (!val) return urls;
  if (typeof val === "string") {
    urls.push(val);
  } else if (Array.isArray(val)) {
    for (const item of val) {
      urls.push(...extractImageUrlsFromJsonLdValue(item));
    }
  } else if (typeof val === "object") {
    if (typeof val.url === "string") urls.push(val.url);
    else if (typeof val.contentUrl === "string") urls.push(val.contentUrl);
  }
  return urls;
}

function collectJsonLdProducts(node, out = []) {
  if (!node) return out;
  if (Array.isArray(node)) {
    for (const item of node) collectJsonLdProducts(item, out);
    return out;
  }
  if (typeof node !== "object") return out;

  const rawType = node["@type"];
  const types = Array.isArray(rawType) ? rawType : rawType ? [rawType] : [];
  if (types.some((t) => String(t).toLowerCase() === "product")) {
    out.push(node);
  }
  if (Array.isArray(node["@graph"])) {
    collectJsonLdProducts(node["@graph"], out);
  }
  if (node.mainEntity && typeof node.mainEntity === "object") {
    collectJsonLdProducts(node.mainEntity, out);
  }
  return out;
}

function decodeHtmlAttr(str) {
  return String(str || "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .trim();
}

function extractProductImageUrlFromHtml(html, pageUrl) {
  const text = String(html || "");
  if (!text) return null;

  const resolveCandidate = (raw) => {
    const clean = decodeHtmlAttr(raw);
    if (!clean) return null;
    try {
      const full = new URL(clean, pageUrl).href;
      if (!full.startsWith("https://")) return null;
      if (isLikelyGenericOrLogoImage(full, pageUrl)) return null;
      return full;
    } catch {
      return null;
    }
  };

  // 1. Prioridad: datos estructurados JSON-LD de tipo Product
  const ldRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = ldRegex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const products = collectJsonLdProducts(parsed, []);
      for (const prod of products) {
        const imgs = extractImageUrlsFromJsonLdValue(prod.image);
        for (const candidate of imgs) {
          const valid = resolveCandidate(candidate);
          if (valid) return { url: valid, fuente: "json-ld" };
        }
      }
    } catch {
      // Ignorar bloques JSON-LD malformados
    }
  }

  // 2. Respaldo: etiqueta meta og:image (y og:image:secure_url) en cualquier orden de atributos
  const metaTagRegex = /<meta\b[^>]*>/gi;
  const ogCandidates = [];
  let metaMatch;
  while ((metaMatch = metaTagRegex.exec(text)) !== null) {
    const tag = metaMatch[0];
    const propMatch = tag.match(/\b(?:property|name)=["']([^"']+)["']/i);
    const contentMatch = tag.match(/\bcontent=["']([^"']+)["']/i);
    if (!propMatch || !contentMatch) continue;
    const prop = propMatch[1].trim().toLowerCase();
    if (prop === "og:image:secure_url" || prop === "og:image") {
      ogCandidates.push(contentMatch[1]);
    }
  }

  for (const candidate of ogCandidates) {
    const valid = resolveCandidate(candidate);
    if (valid) return { url: valid, fuente: "og:image" };
  }

  return null;
}

async function processAndResizeProductImage(rawBuffer) {
  const detected = detectAllowedImageFormat(rawBuffer);
  if (!detected) {
    throw new Error("El archivo descargado no es una imagen válida en formato JPG, PNG o WebP.");
  }

  let metadata;
  try {
    metadata = await sharp(rawBuffer, { limitInputPixels: 40_000_000 }).metadata();
  } catch {
    throw new Error("No se pudo decodificar la imagen descargada (archivo dañado o formato no soportado).");
  }

  if (!metadata || !["jpeg", "png", "webp"].includes(metadata.format)) {
    throw new Error("Formato de imagen no permitido. Solo se aceptan imágenes JPG, PNG o WebP.");
  }

  const pipeline = sharp(rawBuffer, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({
      width: MAX_IMAGE_DIM,
      height: MAX_IMAGE_DIM,
      fit: "inside",
      withoutEnlargement: true,
    });

  // Igual que src/lib/imagenUpload.js: preservar PNG si tiene transparencia y <= 700 KB; si no, JPEG 88% con fondo blanco
  if (metadata.hasAlpha) {
    const pngBuf = await pipeline.clone().png({ compressionLevel: 8 }).toBuffer();
    if (pngBuf.length > 0 && pngBuf.length <= MAX_PNG_BYTES) {
      return { buffer: pngBuf, contentType: "image/png" };
    }
  }

  const jpgBuf = await pipeline
    .clone()
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();

  return { buffer: jpgBuf, contentType: "image/jpeg" };
}

async function guardarImagenEnStorage({ bucket, productId, buffer, contentType }) {
  if (!bucket) {
    throw new Error("El bucket de Firebase Storage no está configurado en el servidor.");
  }
  const objectPath = `productos/${productId}`;
  const file = bucket.file(objectPath);
  await file.save(buffer, {
    contentType,
    public: true,
    metadata: {
      cacheControl: "public, max-age=86400",
    },
  });
  return `https://storage.googleapis.com/${bucket.name}/${objectPath}?v=${Date.now()}`;
}

async function descargarYGuardarImagenProducto({
  bucket,
  productId,
  imagenUrl = null,
  urlReferencia = null,
  fetchFn = global.fetch,
  lookupFn = dns.promises.lookup,
}) {
  let targetImageUrl = imagenUrl ? String(imagenUrl).trim() : null;
  let fuente = "imagenUrl";

  if (!targetImageUrl && urlReferencia) {
    const { buffer: htmlBuf, contentType: htmlCt, finalUrl } = await safeFetchHttps(urlReferencia, {
      maxBytes: MAX_HTML_BYTES,
      timeoutMs: FETCH_TIMEOUT_MS,
      accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      label: "documento HTML",
      fetchFn,
      lookupFn,
    });
    if (htmlCt && !htmlCt.includes("html") && !htmlCt.includes("xml") && !htmlCt.includes("text/plain")) {
      throw new Error("La urlReferencia no devolvió una página web HTML válida.");
    }
    const html = htmlBuf.toString("utf8");
    const extracted = extractProductImageUrlFromHtml(html, finalUrl);
    if (!extracted?.url) {
      throw new Error(
        "No se encontró una foto clara del producto en la página de referencia (ni en JSON-LD de tipo Product ni en og:image)."
      );
    }
    targetImageUrl = extracted.url;
    fuente = extracted.fuente;
  }

  if (!targetImageUrl) {
    return { imageUrl: null, fuente: null };
  }

  const { buffer: rawImgBuffer } = await safeFetchHttps(targetImageUrl, {
    maxBytes: MAX_IMAGE_BYTES,
    timeoutMs: FETCH_TIMEOUT_MS,
    accept: "image/jpeg,image/png,image/webp,image/*;q=0.8",
    label: "archivo de imagen",
    fetchFn,
    lookupFn,
  });

  const { buffer: resizedBuffer, contentType } = await processAndResizeProductImage(rawImgBuffer);
  const storedUrl = await guardarImagenEnStorage({
    bucket,
    productId,
    buffer: resizedBuffer,
    contentType,
  });

  return { imageUrl: storedUrl, contentType, fuente, origenUrl: targetImageUrl };
}

module.exports = {
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIM,
  isPrivateIp,
  assertSafePublicHttpsUrl,
  safeFetchHttps,
  detectAllowedImageFormat,
  isLikelyGenericOrLogoImage,
  extractProductImageUrlFromHtml,
  processAndResizeProductImage,
  descargarYGuardarImagenProducto,
};
