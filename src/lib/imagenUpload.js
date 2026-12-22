// Utilidades client-side para normalizar y convertir imágenes (incluyendo .webp/.avif)
// antes de subirlas a Firebase Storage, con respaldo compacto a data URL si Storage falla.

const EXT_TO_MIME = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  bmp: "image/bmp",
};

export function inferImageContentType(file) {
  const rawType = (file?.type || "").split(";")[0].trim().toLowerCase();
  if (rawType && rawType.startsWith("image/") && rawType !== "image/x-icon") {
    return rawType === "image/jpg" ? "image/jpeg" : rawType;
  }
  const name = (file?.name || "").toLowerCase();
  const match = name.match(/\.([a-z0-9]+)$/);
  if (match && EXT_TO_MIME[match[1]]) {
    return EXT_TO_MIME[match[1]];
  }
  return "image/jpeg";
}

function esFormatoParaConvertir(contentType, fileName = "") {
  const lowerName = String(fileName || "").toLowerCase();
  return (
    contentType === "image/webp" ||
    contentType === "image/avif" ||
    contentType === "image/bmp" ||
    lowerName.endsWith(".webp") ||
    lowerName.endsWith(".avif") ||
    lowerName.endsWith(".bmp")
  );
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob || null), type, quality);
    } catch {
      resolve(null);
    }
  });
}

async function decodificarImagen(file) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        close: () => {
          try { bitmap.close(); } catch {}
        },
      };
    } catch {
      // Continúa al respaldo con <img>
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo decodificar la imagen"));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width || 1,
      height: img.naturalHeight || img.height || 1,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      close: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function calcularDimensiones(width, height, maxDim) {
  if (!width || !height) return { w: maxDim, h: maxDim };
  const scale = Math.min(1, maxDim / Math.max(width, height));
  return {
    w: Math.max(1, Math.round(width * scale)),
    h: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Normaliza un archivo o Blob de imagen para subirlo a Firebase Storage.
 * Convierte automáticamente archivos .webp / .avif / .bmp a PNG (o JPEG si es pesado)
 * para garantizar compatibilidad total y asegura un contentType válido.
 */
export async function normalizarImagenParaSubir(file, maxDim = 1000) {
  const inferred = inferImageContentType(file);
  const rawType = (file?.type || "").split(";")[0].trim().toLowerCase();
  const necesitaConversion =
    esFormatoParaConvertir(inferred, file?.name) ||
    !rawType ||
    !rawType.startsWith("image/");

  if (!necesitaConversion || typeof document === "undefined") {
    return { blob: file, contentType: inferred };
  }

  let decoded = null;
  try {
    decoded = await decodificarImagen(file);
    const { w, h } = calcularDimensiones(decoded.width, decoded.height, maxDim);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { blob: file, contentType: inferred };
    decoded.draw(ctx, w, h);

    // Intentar PNG primero para preservar transparencia en fotos de productos/medicamentos
    const pngBlob = await canvasToBlob(canvas, "image/png");
    if (pngBlob && pngBlob.size > 0 && pngBlob.size <= 700 * 1024) {
      return { blob: pngBlob, contentType: "image/png" };
    }

    // Si PNG pesa demasiado, usar JPEG con fondo blanco
    const jpgCanvas = document.createElement("canvas");
    jpgCanvas.width = w;
    jpgCanvas.height = h;
    const jpgCtx = jpgCanvas.getContext("2d");
    if (jpgCtx) {
      jpgCtx.fillStyle = "#ffffff";
      jpgCtx.fillRect(0, 0, w, h);
      jpgCtx.drawImage(canvas, 0, 0, w, h);
      const jpgBlob = await canvasToBlob(jpgCanvas, "image/jpeg", 0.88);
      if (jpgBlob && jpgBlob.size > 0) {
        return { blob: jpgBlob, contentType: "image/jpeg" };
      }
    }

    if (pngBlob && pngBlob.size > 0) {
      return { blob: pngBlob, contentType: "image/png" };
    }
    return { blob: file, contentType: inferred };
  } catch {
    return { blob: file, contentType: inferred };
  } finally {
    decoded?.close?.();
  }
}

/**
 * Convierte un archivo o Blob de imagen en un Data URL JPEG compacto (< ~180 KB)
 * como respaldo directo en Firestore si Firebase Storage falla al subir.
 */
export async function comprimirImagenADataUrl(file, maxDim = 480) {
  let decoded = null;
  try {
    decoded = await decodificarImagen(file);
    const { w, h } = calcularDimensiones(decoded.width, decoded.height, maxDim);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    decoded.draw(ctx, w, h);

    for (const quality of [0.8, 0.65, 0.5, 0.38]) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl && dataUrl.length <= 240_000) {
        return dataUrl;
      }
    }
    return canvas.toDataURL("image/jpeg", 0.35);
  } catch {
    return null;
  } finally {
    decoded?.close?.();
  }
}
