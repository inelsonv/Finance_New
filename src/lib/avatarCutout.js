/**
 * Extrae una versión PNG con fondo transparente de un frame de avatar
 * con fondo de color sólido usando flood-fill desde los bordes + suavizado
 * de contorno (anti-aliasing), para permitir que el personaje 3D "salga"
 * del círculo con profundidad real.
 */

const cutoutCache = new Map();
const pendingCache = new Map();

function colorDist(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export function extraerCutoutAvatar(src) {
  if (!src || typeof document === "undefined") return Promise.resolve(null);
  if (cutoutCache.has(src)) return Promise.resolve(cutoutCache.get(src));
  if (pendingCache.has(src)) return pendingCache.get(src);

  const promise = new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src) && typeof window !== "undefined" && !src.startsWith(window.location.origin)) {
      img.crossOrigin = "anonymous";
    }
    img.referrerPolicy = "no-referrer";

    img.onload = () => {
      try {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const imgData = ctx.getImageData(0, 0, size, size);
        const data = imgData.data;

        // Promedia las 4 esquinas para detectar el color exacto del fondo sólido
        const corners = [
          [2, 2],
          [size - 3, 2],
          [2, size - 3],
          [size - 3, size - 3],
        ];
        let bgR = 0;
        let bgG = 0;
        let bgB = 0;
        for (const [cx, cy] of corners) {
          const i = (cy * size + cx) * 4;
          bgR += data[i];
          bgG += data[i + 1];
          bgB += data[i + 2];
        }
        bgR /= corners.length;
        bgG /= corners.length;
        bgB /= corners.length;

        const total = size * size;
        const bgMask = new Uint8Array(total);
        const visited = new Uint8Array(total);
        const queue = new Int32Array(total);
        let head = 0;
        let tail = 0;

        const TOLERANCIA_BG = 68;

        const trySeed = (x, y) => {
          const idx = y * size + x;
          if (visited[idx]) return;
          const p = idx * 4;
          if (colorDist(data[p], data[p + 1], data[p + 2], bgR, bgG, bgB) <= TOLERANCIA_BG) {
            visited[idx] = 1;
            bgMask[idx] = 1;
            queue[tail++] = idx;
          }
        };

        // Semillas en los 4 bordes exteriores
        for (let x = 0; x < size; x++) {
          trySeed(x, 0);
          trySeed(x, size - 1);
        }
        for (let y = 0; y < size; y++) {
          trySeed(0, y);
          trySeed(size - 1, y);
        }

        // BFS flood-fill (solo elimina fondo conectado al borde exterior)
        while (head < tail) {
          const idx = queue[head++];
          const x = idx % size;
          const y = (idx - x) / size;

          if (x > 0) trySeed(x - 1, y);
          if (x < size - 1) trySeed(x + 1, y);
          if (y > 0) trySeed(x, y - 1);
          if (y < size - 1) trySeed(x, y + 1);
        }

        // Aplica transparencia total al fondo detectado
        for (let i = 0; i < total; i++) {
          if (bgMask[i]) {
            data[i * 4 + 3] = 0;
          }
        }

        // Suavizado anti-alias de 1-2px en la frontera del personaje
        const FEATHER_MAX = 112;
        for (let y = 1; y < size - 1; y++) {
          for (let x = 1; x < size - 1; x++) {
            const idx = y * size + x;
            if (bgMask[idx]) continue;
            const tocaFondo =
              bgMask[idx - 1] ||
              bgMask[idx + 1] ||
              bgMask[idx - size] ||
              bgMask[idx + size] ||
              bgMask[idx - size - 1] ||
              bgMask[idx - size + 1] ||
              bgMask[idx + size - 1] ||
              bgMask[idx + size + 1];
            if (!tocaFondo) continue;

            const p = idx * 4;
            const d = colorDist(data[p], data[p + 1], data[p + 2], bgR, bgG, bgB);
            if (d < FEATHER_MAX) {
              const t = Math.max(0, Math.min(1, (d - TOLERANCIA_BG * 0.72) / (FEATHER_MAX - TOLERANCIA_BG * 0.72)));
              data[p + 3] = Math.round(t * 255);
            }
          }
        }

        ctx.putImageData(imgData, 0, 0);
        const url = canvas.toDataURL("image/png");
        cutoutCache.set(src, url);
        pendingCache.delete(src);
        resolve(url);
      } catch {
        pendingCache.delete(src);
        resolve(null);
      }
    };

    img.onerror = () => {
      pendingCache.delete(src);
      resolve(null);
    };

    img.src = src;
  });

  pendingCache.set(src, promise);
  return promise;
}
