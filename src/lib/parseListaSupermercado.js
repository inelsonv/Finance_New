// Parser inteligente para listas copiadas desde SupermercadosRD, WhatsApp, CSV o texto libre.
import { normalizarTexto } from "./supermercadosRd";
import imgCepilloPlanchita from "../assets/images/cepillo_planchita_vaniplas_1797847356070.jpg";
import imgCubeta15l from "../assets/images/cubeta_grande_15l_1797847356006.jpg";

export const SUPERMERCADOS_RD_URL_DEFAULT = "https://supermercadosrd.com/lists/1623";
export const STORAGE_KEY_SUPERMERCADO_SEED_CFBD21FE = "smart-finance-supermercado-cfbd21fe-v2";

// Respaldo exacto del archivo Listado_Compra_cfbd21fe (20 productos · Total RD$ 3,028.00)
export const LISTADO_COMPRA_ACTUAL = [
  {
    codigoRef: "1761",
    nombre: "Aguacate (malla)",
    presentacion: "1 paquete (2 und)",
    cantidad: 1,
    precioUnitario: 70,
    categoria: "Frutas y vegetales",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/aguacate-malla-paq/1761",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/175057/1-und-00003.webp?v=639154047047570000",
    checked: false,
  },
  {
    codigoRef: "1795",
    nombre: "Aguacate",
    presentacion: "1 und",
    cantidad: 1,
    precioUnitario: 39,
    categoria: "Frutas y vegetales",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/aguacate/1795",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/175057/1-und-00003.webp?v=639154047047570000",
    checked: false,
  },
  {
    codigoRef: "16861",
    nombre: "Bravo Tuna Trozos en Aceite 170.1 g",
    presentacion: "1 lata",
    cantidad: 1,
    precioUnitario: 109,
    categoria: "Alimentos",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/bravo-tuna-trozos-aceite/16861",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/160352/1-und-8852021002240.jpg?v=639090408303530000",
    checked: false,
  },
  {
    codigoRef: "16862",
    nombre: "Bravo Tuna Trozos en Agua 170.1 g",
    presentacion: "2 latas",
    cantidad: 2,
    precioUnitario: 109,
    categoria: "Alimentos",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/bravo-tuna-trozos-agua/16862",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/160354/1-und-8852021002257.jpg?v=639090408313670000",
    checked: false,
  },
  {
    codigoRef: "28152",
    nombre: "Esponja para Baños Cero Rayas Scotch-Brite",
    presentacion: "1 und",
    cantidad: 1,
    precioUnitario: 134,
    categoria: "Limpieza",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/esponja-para-banos-cero-rayas-scotch-brite/28152",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/167252/1-und-7441002707031.jpg?v=639116988131730000",
    checked: false,
  },
  {
    codigoRef: "28221",
    nombre: "Desinfectante Fabuloso Lavanda 900 ml",
    presentacion: "1 und",
    cantidad: 1,
    precioUnitario: 94,
    categoria: "Limpieza",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/desinfectante-fragancia-lavanda-fabuloso/28221",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/157646/1-und-099176132684.webp?v=639070303836730000",
    checked: false,
  },
  {
    codigoRef: "30786",
    nombre: "Bravo Cloro 3.8 l",
    presentacion: "1 und",
    cantidad: 1,
    precioUnitario: 84,
    categoria: "Limpieza",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/bravo-cloro/30786",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/182572/1-und-2100003469366.webp?v=639323529013970000",
    checked: false,
  },
  {
    codigoRef: "30893",
    nombre: "Bravo Limpia Inodoros Líquido 700 ml",
    presentacion: "1 und",
    cantidad: 1,
    precioUnitario: 79,
    categoria: "Limpieza",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/bravo-limpia-inodoros-liquido/30893",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/164633/1-und-2100002979774.jpg?v=639105019479530000",
    checked: false,
  },
  {
    codigoRef: "30920",
    nombre: "Bravo Guante Multiuso Grande",
    presentacion: "1 par",
    cantidad: 1,
    precioUnitario: 74,
    categoria: "Limpieza",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/bravo-guante-multiuso-grande/30920",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/165925/1-und-021200510090.jpg?v=639111957151030000",
    checked: false,
  },
  {
    codigoRef: "31036",
    nombre: "Vaniplas Cepillo Planchita",
    presentacion: "1 und",
    cantidad: 1,
    precioUnitario: 119,
    categoria: "Limpieza",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/vaniplas-cepillo-planchita/31036",
    imagenUrl: imgCepilloPlanchita,
    checked: false,
  },
  {
    codigoRef: "31098",
    nombre: "Guateplas Cubeta Grande 15 l",
    presentacion: "1 und",
    cantidad: 1,
    precioUnitario: 279,
    categoria: "Limpieza",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/guateplas-cubeta-grande-15lt/31098",
    imagenUrl: imgCubeta15l,
    checked: false,
  },
  {
    codigoRef: "31953",
    nombre: "Jabón Aloe Protex 330 g (3 und)",
    presentacion: "2 paquetes",
    cantidad: 2,
    precioUnitario: 149,
    categoria: "Higiene personal",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/jabon-aloe-protex-3-und/31953",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/157600/1-und-099176922391.webp?v=639070303592200000",
    checked: false,
  },
  {
    codigoRef: "32309",
    nombre: "Cepillo Dental Colgate Pro Cuidado (2 und)",
    presentacion: "1 paquete",
    cantidad: 1,
    precioUnitario: 219,
    categoria: "Higiene personal",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/cepillo-dental-colgate-pro-cuidado/32309",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/161371/1-und-7509546668659.jpg?v=639094586176900000",
    checked: false,
  },
  {
    codigoRef: "34407",
    nombre: "Huevos Blancos",
    presentacion: "30 und",
    cantidad: 1,
    precioUnitario: 203,
    categoria: "Alimentos",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/huevos-blancos/34407",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/176562/1-und-2100002978128.webp?v=639186417029800000",
    checked: false,
  },
  {
    codigoRef: "38142",
    nombre: "Bravo Papel Higiénico Compacto",
    presentacion: "12 rollos",
    cantidad: 1,
    precioUnitario: 359,
    categoria: "Higiene personal",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/bravo-papel-higienico-compacto/38142",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/164596/1-und-2100002978456.jpg?v=639105019196500000",
    checked: false,
  },
  {
    codigoRef: "38143",
    nombre: "Bravo Papel Higiénico Compacto",
    presentacion: "4 rollos",
    cantidad: 1,
    precioUnitario: 119,
    categoria: "Higiene personal",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/bravo-papel-higienico-compacto/38143",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/164588/1-und-2100002978470.jpg?v=639105019140230000",
    checked: false,
  },
  {
    codigoRef: "38146",
    nombre: "Bravo Enjuague Bucal Menta Flúor 500 ml",
    presentacion: "1 und",
    cantidad: 1,
    precioUnitario: 124,
    categoria: "Higiene personal",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/bravo-enjuague-bucal-menta-fluor/38146",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/164760/1-und-7702035431110.jpg?v=639105021815870000",
    checked: false,
  },
  {
    codigoRef: "38158",
    nombre: "Bravo Rasuradora 2 Hojas",
    presentacion: "5 und",
    cantidad: 1,
    precioUnitario: 79,
    categoria: "Higiene personal",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/bravo-rasuradora-2-hojas/38158",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/170567/1-und-070330709881.jpg?v=639135987166800000",
    checked: false,
  },
  {
    codigoRef: "38193",
    nombre: "Bravo Crema Facial Piel Normal 50 ml",
    presentacion: "1 und",
    cantidad: 1,
    precioUnitario: 199,
    categoria: "Higiene personal",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/bravo-crema-facial-piel-normal/38193",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/174696/1-und-8429420222779.jpg?v=639153117010970000",
    checked: false,
  },
  {
    codigoRef: "54254",
    nombre: "Bravo Crema Corporal Argán 400 ml",
    presentacion: "1 und",
    cantidad: 1,
    precioUnitario: 129,
    categoria: "Higiene personal",
    tienda: "Bravo",
    enlace: "https://supermercadosrd.com/productos/bravo-crema-corporal-argan/54254",
    imagenUrl: "https://gruporamos.vteximg.com.br/arquivos/ids/164954/1-und-7501054504535.jpg?v=639105022982900000",
    checked: false,
  },
];

const IMAGEN_POR_CODIGO = new Map(
  LISTADO_COMPRA_ACTUAL.map((it) => [String(it.codigoRef), it.imagenUrl])
);

export function resolverImagenSupermercado(item) {
  if (!item) return null;
  if (item.imagenUrl && String(item.imagenUrl).trim()) return String(item.imagenUrl).trim();
  const code = item.codigoRef ? String(item.codigoRef).trim() : "";
  if (code && IMAGEN_POR_CODIGO.has(code)) return IMAGEN_POR_CODIGO.get(code);
  const urlMatch = String(item.enlace || "").match(/\/(\d+)\/?$/);
  if (urlMatch && IMAGEN_POR_CODIGO.has(urlMatch[1])) return IMAGEN_POR_CODIGO.get(urlMatch[1]);
  const n = normalizarTexto(item.nombre || "");
  if (!n) return null;
  const hit = LISTADO_COMPRA_ACTUAL.find((it) => normalizarTexto(it.nombre) === n);
  return hit?.imagenUrl || null;
}

export const CATEGORIAS_SUPERMERCADO = [
  "Alimentos",
  "Carnes",
  "Lácteos",
  "Frutas y vegetales",
  "Bebidas",
  "Limpieza",
  "Higiene personal",
  "Otros",
];

export const TIENDAS_SUPERMERCADO = [
  "Bravo",
  "Sirena",
  "Nacional",
  "Jumbo",
  "Olé",
  "PriceSmart",
  "Otra",
];

export function inferirCategoriaSupermercado(nombre) {
  const n = normalizarTexto(nombre);
  if (/(jabon|shampoo|champu|desodorante|pasta dental|cepillo dental|papel higien|toalla sanit|crema corp|protector solar|rasuradora|afeitar|enjuague bucal|colonia|talco|panal|toallita|higiene|gel bano|acondicionador|locion|labial|algodon)/.test(n)) {
    return "Higiene personal";
  }
  if (/(cloro|detergente|suavizante|desinfectante|lavaplatos|limpiador|escoba|suape|trapeador|bolsa basura|servilleta|papel toalla|esponja|insecticida|ambientador|aromatizante|mistolin|ariel|ace |fabuloso|blanqueador|brillo|quitamancha)/.test(n)) {
    return "Limpieza";
  }
  if (/(pollo|res|cerdo|carne|jamon|salchicha|salami|chuleta|pescado|atun|sardina|tocino|bacon|chorizo|longaniza|mortadela|pavo|lomo|filete|pechuga|muslo|alitas|camaron|salmon|bacalao|tilapia|marisco|chicharron|molida|costilla|bistec)/.test(n)) {
    return "Carnes";
  }
  if (/(leche|queso|yogurt|yogur|mantequilla|crema de leche|evaporada|condensada|nata|mozzarella|cheddar|gouda|provolone|requeson|ricotta|crema batida)/.test(n)) {
    return "Lácteos";
  }
  if (/(platano|guineo|yuca|papa|cebolla|ajo|tomate|manzana|zanahoria|lechuga|repollo|brocoli|coliflor|pepino|berenjena|aji|pimiento|limon|naranja|pina|chinola|fresa|uva|pera|melon|sandia|mango|papaya|lechosa|aguacate|coco|yautia|name|batata|auyama|cilantro|perejil|verdura|fruta|vegetal)/.test(n)) {
    return "Frutas y vegetales";
  }
  if (/(agua |refresco|jugo|nectar|soda|cerveza|vino|ron |whisky|te |cafe |malt|energiz|hidratante|gaseosa|coca|pepsi|sprite|fanta|presidente|bebida|batido|chocomilk|frutop|tang|clight|country club|red rock|kist)/.test(n)) {
    return "Bebidas";
  }
  if (/(arroz|habichuela|aceite|pan |huevo|margarina|azucar|sal |harina|pasta|spaghetti|espagueti|salsa|ketchup|mayonesa|vinagre|galleta|cereal|avena|chocolate|pudin|casabe|dulce|helado|pizza|hamburguesa|nugget|palomitas|maiz|guisante|lenteja|garbanzo|frijol|tortilla|tostada|empanada|croqueta|lasagna|fideo|macarron|penne|codito|aceituna|pepinillo|mostaza|adobo|sazon|caldo|sopita|sopa|mermelada|miel|nutella|mani|almendra|nuez|pasa|granola|postre|bizcocho|corn flakes|oreo|chips|snack)/.test(n)) {
    return "Alimentos";
  }
  return "Otros";
}

function parseMontoRD(raw) {
  if (!raw) return 0;
  let limpio = String(raw)
    .replace(/rd\$|dop|\$/gi, "")
    .replace(/\s+/g, "")
    .trim();
  if (!limpio) return 0;
  // Si tiene coma y punto, el último suele ser el decimal
  if (limpio.includes(",") && limpio.includes(".")) {
    if (limpio.lastIndexOf(",") > limpio.lastIndexOf(".")) {
      limpio = limpio.replace(/\./g, "").replace(",", ".");
    } else {
      limpio = limpio.replace(/,/g, "");
    }
  } else if (limpio.includes(",")) {
    const parts = limpio.split(",");
    limpio = parts[parts.length - 1].length === 2 ? limpio.replace(",", ".") : limpio.replace(/,/g, "");
  }
  const n = Number(limpio);
  return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(2)) : 0;
}

function limpiarNombreLinea(str) {
  return String(str || "")
    .replace(/^[-*•·✓✔☑☐[\]\s\d.)]+/, (m) => {
      // Quitar viñetas o numeración "1. " / "- ", conservar números que son parte de nombre como "10 lb"
      if (/^\s*[-*•·✓✔☑☐[\]]/.test(m)) return "";
      if (/^\s*\d+[.)]\s+$/.test(m)) return "";
      return m;
    })
    .replace(/\s{2,}/g, " ")
    .replace(/[-–—:|]+$/, "")
    .trim();
}

function esLineaRuido(line) {
  const n = normalizarTexto(line);
  if (!n || n.length < 2) return true;
  if (/^(total|subtotal|impuesto|itbis|descuento|cantidad|producto|precio|lista|supermercadosrd|supermercados rd|compartir|copiar|agregar|eliminar|editar|iniciar sesion|registrarse|buscar|ver mas|ver todos|menu|inicio|categorias|mi cuenta|carrito|resumen|ahorro|tienda|comparar|ordenar|filtrar|siguiente|anterior|cerrar|guardar)$/.test(n)) {
    return true;
  }
  if (/^https?:\/\//i.test(line.trim())) return true;
  if (/^(total|subtotal)\b.*[\d.,]+/i.test(line.trim())) return true;
  return false;
}

function detectarTiendaEnTexto(line) {
  const n = normalizarTexto(line);
  if (/\bbravo\b/.test(n)) return "Bravo";
  if (/\bsirena\b|\bla sirena\b/.test(n)) return "Sirena";
  if (/\bnacional\b/.test(n)) return "Nacional";
  if (/\bjumbo\b/.test(n)) return "Jumbo";
  if (/\bole\b/.test(n)) return "Olé";
  if (/\bpricesmart\b/.test(n)) return "PriceSmart";
  return "";
}

function parseLineaUnica(rawLine, tiendaDefault = "Bravo") {
  const line = String(rawLine || "").trim();
  if (!line || esLineaRuido(line)) return null;

  // CSV o TSV (tabulador o coma con precio al final)
  if (line.includes("\t") || (line.split(";").length >= 2) || (line.split(",").length >= 2 && /[\d.,]+$/.test(line))) {
    const delim = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
    const cols = line.split(delim).map((c) => c.replace(/^"|"$/g, "").trim()).filter(Boolean);
    if (cols.length >= 2) {
      let nombre = cols[0];
      let cantidad = 1;
      let precio = 0;
      let tienda = tiendaDefault;
      if (/^\d+(?:\.\d+)?$/.test(cols[0]) && cols.length >= 3) {
        cantidad = Math.max(Number(cols[0]) || 1, 1);
        nombre = cols[1];
        precio = parseMontoRD(cols[2]);
        tienda = detectarTiendaEnTexto(cols.slice(3).join(" ")) || tiendaDefault;
      } else {
        for (const col of cols.slice(1)) {
          const t = detectarTiendaEnTexto(col);
          if (t) {
            tienda = t;
            continue;
          }
          if (/^x?\s*\d+(?:\.\d+)?\s*(?:und|u|unid)?$/i.test(col) && cantidad === 1 && !/rd\$|\$/i.test(col)) {
            cantidad = Math.max(Number(col.replace(/[^0-9.]/g, "")) || 1, 1);
            continue;
          }
          if (/(?:rd\$|\$|[\d]+[.,]\d{2})/i.test(col) && precio === 0) {
            precio = parseMontoRD(col);
          }
        }
      }
      const cleanName = limpiarNombreLinea(nombre);
      if (cleanName && !esLineaRuido(cleanName)) {
        return {
          nombre: cleanName,
          cantidad,
          precioUnitario: precio,
          tienda,
          categoria: inferirCategoriaSupermercado(cleanName),
          checked: false,
        };
      }
    }
  }

  let trabajo = line;
  let cantidad = 1;
  let precioUnitario = 0;
  let tienda = detectarTiendaEnTexto(trabajo) || tiendaDefault;

  // Extraer precio explícito RD$ 125.00 o $125.00 (tomar el último si hay varios)
  const priceMatches = [...trabajo.matchAll(/(?:rd\$|dop|\$)\s*([\d.,]+)/gi)];
  if (priceMatches.length > 0) {
    const last = priceMatches[priceMatches.length - 1];
    precioUnitario = parseMontoRD(last[1]);
    trabajo = trabajo.replace(last[0], " ").trim();
  } else {
    // Precio suelto al final tipo "Leche 1L - 85.00"
    const trailingMatch = trabajo.match(/[-–—:\s](\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2}))\s*$/);
    if (trailingMatch) {
      precioUnitario = parseMontoRD(trailingMatch[1]);
      trabajo = trabajo.slice(0, trailingMatch.index).trim();
    }
  }

  // Extraer cantidad: "2x ...", "x2 ...", "... (2)", "... x 3"
  const qtyStart = trabajo.match(/^(?:[-*•·]\s*)?(\d+(?:[.,]\d+)?)\s*[x×]\s+/i);
  const qtyEnd = trabajo.match(/(?:\s+[x×]\s*(\d+(?:[.,]\d+)?)|\s*\((\d+)\s*(?:und|u|unid|paq|lb|lbs)?\))\s*$/i);
  if (qtyStart) {
    cantidad = Math.max(Number(qtyStart[1].replace(",", ".")) || 1, 1);
    trabajo = trabajo.slice(qtyStart[0].length).trim();
  } else if (qtyEnd) {
    const rawQ = qtyEnd[1] || qtyEnd[2];
    cantidad = Math.max(Number(rawQ.replace(",", ".")) || 1, 1);
    trabajo = trabajo.slice(0, qtyEnd.index).trim();
  }

  // Si venían dos precios y uno era el total, mantenerlo limpio
  const cleanName = limpiarNombreLinea(trabajo)
    .replace(/\b(supermercados?\s+)?(bravo|sirena|la sirena|nacional|jumbo|ole|pricesmart)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[-–—:|]+$/, "")
    .trim();

  if (!cleanName || cleanName.length < 2 || esLineaRuido(cleanName)) return null;

  return {
    nombre: cleanName,
    cantidad,
    precioUnitario,
    tienda,
    categoria: inferirCategoriaSupermercado(cleanName),
    checked: false,
  };
}

export function parsearTextoListaSupermercado(texto, tiendaDefault = "Bravo") {
  const rawLines = String(texto || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const items = [];
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    // Si es una línea que solo tiene un precio y ya hay un ítem previo sin precio, asociarlo
    if (/^(?:rd\$|dop|\$)\s*[\d.,]+$/i.test(line)) {
      if (items.length > 0 && items[items.length - 1].precioUnitario === 0) {
        items[items.length - 1].precioUnitario = parseMontoRD(line);
      }
      continue;
    }
    // Si es una línea que solo indica cantidad "x2" o "2" y el item previo tiene nombre
    if (/^(?:x|cant\.?:?\s*)?\d+(?:[.,]\d+)?$/i.test(line) && line.length <= 5) {
      if (items.length > 0) {
        const q = Number(line.replace(/[^0-9.,]/g, "").replace(",", "."));
        if (q > 0 && q <= 100 && items[items.length - 1].cantidad === 1) {
          items[items.length - 1].cantidad = q;
        }
      }
      continue;
    }
    // Si es solo nombre de tienda, asociarlo al item previo
    const soloTienda = detectarTiendaEnTexto(line);
    if (soloTienda && normalizarTexto(line).split(" ").length <= 3) {
      if (items.length > 0) items[items.length - 1].tienda = soloTienda;
      continue;
    }

    const parsed = parseLineaUnica(line, tiendaDefault);
    if (parsed) {
      items.push(parsed);
    }
  }

  return items;
}
