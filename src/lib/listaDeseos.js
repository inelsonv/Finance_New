// Datos iniciales, utilidades y parser CSV para la Lista de Deseos (productos Amazon + envío FigiBox).
import imgGoolooA3 from "../assets/images/gooloo_a3_jumpstarter_1797762543527.jpg";
import imgEvoloopEgg from "../assets/images/evoloop_egg_cooker_1797762543896.jpg";
import imgObdLink from "../assets/images/obdlink_mx_scanner_1797762543913.jpg";
import imgSkullcandy from "../assets/images/skullcandy_indy_evo_1797762544543.jpg";
import imgTravelisimo from "../assets/images/travelisimo_lunchbox_1797846369706.jpg";

export const STORAGE_KEY_DESEOS_SEEDED = "smart-finance-lista-deseos-seeded-v1";
export const STORAGE_KEY_DESEOS_SYNC_V2 = "smart-finance-lista-deseos-sync-c54966c9-v1";
export const TARIFA_FIGIBOX_DEFAULT = 3.98;
export const ENVIO_MINIMO_FIGIBOX_DEFAULT = 1.99;

const IMAGENES_AMAZON_DEFAULT_POR_ID = {
  "1": "https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/71d48Oif4AL._AC_SL1500_.jpg",
  "2": "https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/61ryxotXVDL._AC_SL1500_.jpg",
  "3": "https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/61x3FlaBUDL._AC_SL1200_.jpg",
  "4": "https://m.media-amazon.com/images/W/BW_MEDIAX_AVIF_MEASUREMENT_1306696-T4/images/I/6119HR9g38L._AC_SL1500_.jpg",
};

const IMAGENES_DEFAULT_POR_ID = {
  "1": imgGoolooA3,
  "2": imgEvoloopEgg,
  "3": imgObdLink,
  "4": imgSkullcandy,
  "5": imgTravelisimo,
};

const IMAGENES_DEFAULT_POR_CLAVE = [
  { match: /gooloo/i, img: imgGoolooA3, amazon: IMAGENES_AMAZON_DEFAULT_POR_ID["1"] },
  { match: /evoloop|egg\s*cooker/i, img: imgEvoloopEgg, amazon: IMAGENES_AMAZON_DEFAULT_POR_ID["2"] },
  { match: /obdlink|obd2/i, img: imgObdLink, amazon: IMAGENES_AMAZON_DEFAULT_POR_ID["3"] },
  { match: /skullcandy|indy\s*evo/i, img: imgSkullcandy, amazon: IMAGENES_AMAZON_DEFAULT_POR_ID["4"] },
  { match: /travelisimo|lonchera\s*el[eé]ctrica/i, img: imgTravelisimo, amazon: "" },
];

// Respaldo exacto del archivo Lista_Deseos_2837b90c adjuntado por el usuario.
export const DESEOS_INICIALES = [
  {
    idOriginal: "1",
    producto: "GOOLOO A3 12V 3000A con compresor de aire",
    precioOfertaUSD: 69.96,
    precioListaUSD: 89.99,
    enlace: "https://www.amazon.com/s?k=GOOLOO+A3",
    pesoLb: 3.48,
    tarifaFigiBox: 3.98,
    envioEstimadoUSD: 13.85,
    costoTotalUSD: 83.81,
    estado: "deseado",
    imagenUrl: IMAGENES_AMAZON_DEFAULT_POR_ID["1"],
    notas: "",
  },
  {
    idOriginal: "2",
    producto:
      "Evoloop Rapid Egg Cooker Electric 6 Eggs Capacity, Soft, Medium, Hard Boiled, Poacher, Omelet Maker Egg Poacher With Auto Shut-Off, BPA Free",
    precioOfertaUSD: 23.99,
    precioListaUSD: 29.99,
    enlace: "https://www.amazon.com/dp/B0B9P17YHK",
    pesoLb: 2.03,
    tarifaFigiBox: 3.98,
    envioEstimadoUSD: 8.08,
    costoTotalUSD: 32.07,
    estado: "deseado",
    imagenUrl: IMAGENES_AMAZON_DEFAULT_POR_ID["2"],
    notas: "",
  },
  {
    idOriginal: "3",
    producto: "OBDLink MX+ OBD2 Bluetooth Scanner for iPhone, Android, and Windows",
    precioOfertaUSD: 139.95,
    precioListaUSD: 139.95,
    enlace: "https://www.amazon.com/dp/B07JFRFJG6",
    pesoLb: 0.06,
    tarifaFigiBox: 3.98,
    envioEstimadoUSD: 1.99,
    costoTotalUSD: 141.94,
    estado: "deseado",
    imagenUrl: IMAGENES_AMAZON_DEFAULT_POR_ID["3"],
    notas: "",
  },
  {
    idOriginal: "4",
    producto:
      "Skullcandy Indy Evo - Auriculares inalámbricos intrauditivos, batería de 30 horas, micrófono, funciona con dispositivos iPhone, Android y Bluetooth, color negro",
    precioOfertaUSD: 29.99,
    precioListaUSD: null,
    enlace: "https://www.amazon.com/dp/B084SC59D7/",
    pesoLb: 0.11,
    tarifaFigiBox: 3.98,
    envioEstimadoUSD: 1.99,
    costoTotalUSD: 31.98,
    estado: "deseado",
    imagenUrl: IMAGENES_AMAZON_DEFAULT_POR_ID["4"],
    notas: "",
  },
  {
    idOriginal: "5",
    producto: "TRAVELISIMO Lonchera eléctrica 100 W, 1.5 L, 12/24/110 V (incluye bolsa)",
    precioOfertaUSD: 39.99,
    precioListaUSD: null,
    enlace: "https://www.amazon.com/dp/B0D22TGD88",
    pesoLb: 2.2,
    tarifaFigiBox: 3.98,
    envioEstimadoUSD: 8.76,
    costoTotalUSD: 48.75,
    estado: "deseado",
    imagenUrl: "",
    notas: "",
  },
];

export function resolverImagenDeseo(item, soloRespaldoLocal = false) {
  if (!item) return null;
  if (!soloRespaldoLocal && item.imagenUrl && String(item.imagenUrl).trim()) return item.imagenUrl;
  const idStr = item.idOriginal != null ? String(item.idOriginal).trim() : "";
  if (idStr) {
    if (!soloRespaldoLocal && IMAGENES_AMAZON_DEFAULT_POR_ID[idStr]) return IMAGENES_AMAZON_DEFAULT_POR_ID[idStr];
    if (IMAGENES_DEFAULT_POR_ID[idStr]) return IMAGENES_DEFAULT_POR_ID[idStr];
  }
  const nombre = String(item.producto || "");
  for (const regla of IMAGENES_DEFAULT_POR_CLAVE) {
    if (regla.match.test(nombre)) return soloRespaldoLocal ? regla.img : regla.amazon || regla.img;
  }
  return null;
}

export function calcularEnvioFigiBox(pesoLb, tarifa = TARIFA_FIGIBOX_DEFAULT) {
  const peso = Number(pesoLb) || 0;
  const tar = Number(tarifa) > 0 ? Number(tarifa) : TARIFA_FIGIBOX_DEFAULT;
  if (peso <= 0) return 0;
  const calc = peso * tar;
  return Number(Math.max(calc, ENVIO_MINIMO_FIGIBOX_DEFAULT).toFixed(2));
}

export function calcularTotalDeseoUSD(item) {
  if (!item) return 0;
  const totalGuardado = Number(item.costoTotalUSD);
  if (Number.isFinite(totalGuardado) && totalGuardado > 0) return Number(totalGuardado.toFixed(2));
  const precio = Number(item.precioOfertaUSD) || Number(item.precioListaUSD) || 0;
  const envio = Number(item.envioEstimadoUSD) || calcularEnvioFigiBox(item.pesoLb, item.tarifaFigiBox);
  return Number((precio + envio).toFixed(2));
}

export function calcularCostoDOP(costoUSD, tasaUSD = 60) {
  const usd = Number(costoUSD) || 0;
  const tasa = Number(tasaUSD) > 0 ? Number(tasaUSD) : 60;
  return Math.round(usd * tasa);
}

export function calcularDescuentoPct(item) {
  const oferta = Number(item?.precioOfertaUSD);
  const lista = Number(item?.precioListaUSD);
  if (!Number.isFinite(oferta) || !Number.isFinite(lista) || lista <= 0 || oferta >= lista) return 0;
  return Math.round(((lista - oferta) / lista) * 100);
}

function splitCsvLine(line, delimiter) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normHeader(txt) {
  return String(txt || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function toNumOrNull(val) {
  if (val == null || String(val).trim() === "") return null;
  const limpio = String(val).replace(/[^0-9.,-]/g, "").replace(",", ".");
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

export function parsearListaDeseosFilas(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return [];

  const headerRow = Array.isArray(rows[0]) ? rows[0] : [];
  const headers = headerRow.map(normHeader);
  const findCol = (preds, excludeIdx = -1) =>
    headers.findIndex((h, idx) => idx !== excludeIdx && preds.some((p) => p.test(h)));

  const esUrlImagen = (val) => {
    const s = String(val || "").trim();
    if (!/^https?:\/\//i.test(s)) return false;
    return /\.(jpg|jpeg|png|webp|gif|avif)(\?|$)/i.test(s) || /m\.media-amazon\.com\/images|images-na\.ssl-images-amazon\.com|googleusercontent\.com/i.test(s);
  };

  const idxId = findCol([/^id$/]);
  const idxImagen = findCol([/imagen/, /foto/, /image/, /\bimg\b/, /miniatura/, /thumbnail/, /portada/, /picture/]);
  const idxProducto = findCol([/producto/, /nombre/, /articulo/, /item/], idxImagen);
  const idxOferta = findCol([/oferta/, /precio\s*actual/, /precio/], idxImagen);
  const idxLista = findCol([/lista/, /regular/], idxImagen);
  const idxEnlace = findCol([/enlace/, /link/, /url/], idxImagen);
  const idxPeso = findCol([/peso/, /lb/], idxImagen);
  const idxTarifa = findCol([/tarifa/, /figibox.*lb/], idxImagen);
  const idxEnvio = findCol([/envio/, /shipping/], idxImagen);
  const idxTotal = findCol([/total/], idxImagen);

  const items = [];
  for (let i = 1; i < rows.length; i++) {
    const rawCols = Array.isArray(rows[i]) ? rows[i] : [];
    const cols = rawCols.map((c) => (c == null ? "" : String(c).trim()));
    const producto = (idxProducto >= 0 ? cols[idxProducto] : cols[1]) || "";
    if (!producto.trim()) continue;

    const precioOfertaUSD = toNumOrNull(idxOferta >= 0 ? cols[idxOferta] : cols[2]) ?? 0;
    const precioListaUSD = toNumOrNull(idxLista >= 0 ? cols[idxLista] : cols[3]);
    const pesoLb = toNumOrNull(idxPeso >= 0 ? cols[idxPeso] : cols[5]) ?? 0;
    const tarifaFigiBox = toNumOrNull(idxTarifa >= 0 ? cols[idxTarifa] : cols[6]) ?? TARIFA_FIGIBOX_DEFAULT;
    const envioEstimadoUSD =
      toNumOrNull(idxEnvio >= 0 ? cols[idxEnvio] : cols[7]) ?? calcularEnvioFigiBox(pesoLb, tarifaFigiBox);
    const costoTotalUSD =
      toNumOrNull(idxTotal >= 0 ? cols[idxTotal] : cols[8]) ?? Number((precioOfertaUSD + envioEstimadoUSD).toFixed(2));

    let imagenUrl = idxImagen >= 0 ? (cols[idxImagen] || "").trim() : "";
    if (!imagenUrl) {
      const detectada = cols.find((c, idx) => idx !== idxEnlace && esUrlImagen(c));
      if (detectada) imagenUrl = detectada.trim();
    }

    let enlace = (idxEnlace >= 0 ? cols[idxEnlace] : cols[4]) || "";
    if (enlace && esUrlImagen(enlace) && !imagenUrl) {
      imagenUrl = enlace.trim();
      enlace = "";
    }

    items.push({
      idOriginal: (idxId >= 0 ? cols[idxId] : String(i)) || String(i),
      producto: producto.trim(),
      precioOfertaUSD,
      precioListaUSD,
      enlace: enlace.trim(),
      pesoLb,
      tarifaFigiBox,
      envioEstimadoUSD,
      costoTotalUSD,
      imagenUrl,
      estado: "deseado",
      notas: "",
    });
  }

  return items;
}

export function parsearListaDeseosCSV(csvText) {
  if (!csvText || typeof csvText !== "string") return [];
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const headerLine = lines[0];
  const delimiter = headerLine.includes("\t")
    ? "\t"
    : headerLine.split(";").length > headerLine.split(",").length
      ? ";"
      : ",";

  const rows = lines.map((line) => splitCsvLine(line, delimiter));
  return parsearListaDeseosFilas(rows);
}
