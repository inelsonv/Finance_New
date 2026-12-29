import { auth } from "../firebase";
import { extractLast4FromText, normBankLinkText } from "./bankBalanceLink";
import { GASTO_CATS_FIJO, GASTO_CATS_VARIABLE } from "./categorias";
import { fechaStrEnZona } from "./quincenaConfig";
import { calcularFechaPagoTarjeta, categoriaPermitidaEnTarjeta } from "./tarjetaCiclos";

const PREFS_KEY = "smart-finance-apple-pay-prefs-v1";
const IMPORTED_IDS_KEY = "smart-finance-apple-pay-imported-ids-v1";
const PENDING_LOCAL_KEY = "smart-finance-apple-pay-local-pending-v1";
const CUSTOM_API_BASE_KEY = "smart-finance-apple-pay-api-base-v1";

function normalizarBaseApiUrl(raw) {
  const trimmed = String(raw || "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === "https:";
    const isLocalHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    if (!isHttps && !isLocalHttp) return "";
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
  } catch {
    return "";
  }
}

export function leerBaseApiCustomApplePay() {
  try {
    return normalizarBaseApiUrl(localStorage.getItem(CUSTOM_API_BASE_KEY) || "");
  } catch {
    return "";
  }
}

export function guardarBaseApiCustomApplePay(url) {
  const trimmed = String(url || "").trim();
  if (!trimmed) {
    try {
      localStorage.removeItem(CUSTOM_API_BASE_KEY);
    } catch {}
    return "";
  }
  const clean = normalizarBaseApiUrl(trimmed);
  if (!clean) {
    throw new Error("Ingresa una URL válida que empiece por https://");
  }
  try {
    localStorage.setItem(CUSTOM_API_BASE_KEY, clean);
  } catch {}
  return clean;
}

function buildApiUrl(path) {
  const customBase = leerBaseApiCustomApplePay();
  if (customBase) return `${customBase}${path}`;
  const envBase = normalizarBaseApiUrl(import.meta?.env?.VITE_API_BASE_URL || "");
  return envBase ? `${envBase}${path}` : path;
}

export function obtenerBaseApiPublica() {
  const customBase = leerBaseApiCustomApplePay();
  if (customBase) return customBase;
  const envBase = normalizarBaseApiUrl(import.meta?.env?.VITE_API_BASE_URL || "");
  if (envBase) return envBase;
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  return "";
}

export function obtenerWebhookUrlApplePay() {
  const base = obtenerBaseApiPublica();
  return base ? `${base}/api/shortcuts/apple-pay` : "/api/shortcuts/apple-pay";
}

export function obtenerUrlDirectaApplePayBase() {
  if (typeof window === "undefined") return "";
  const origin = window.location.origin.replace(/\/+$/, "");
  const pathname = window.location.pathname || "/";
  return `${origin}${pathname}`;
}

export function leerPreferenciasApplePay() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") {
      return {
        autoImportar: parsed.autoImportar !== false,
        tarjetaDefaultId: typeof parsed.tarjetaDefaultId === "string" ? parsed.tarjetaDefaultId : "",
      };
    }
  } catch {}
  return { autoImportar: true, tarjetaDefaultId: "" };
}

export function guardarPreferenciasApplePay(prefs) {
  const clean = {
    autoImportar: prefs?.autoImportar !== false,
    tarjetaDefaultId: typeof prefs?.tarjetaDefaultId === "string" ? prefs.tarjetaDefaultId : "",
  };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(clean));
  } catch {}
  return clean;
}

export function leerIdsImportadosApplePay() {
  try {
    const raw = localStorage.getItem(IMPORTED_IDS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

export function marcarIdsImportadosApplePay(ids = []) {
  const set = leerIdsImportadosApplePay();
  for (const id of ids) {
    if (id) set.add(String(id));
  }
  try {
    localStorage.setItem(IMPORTED_IDS_KEY, JSON.stringify(Array.from(set).slice(-200)));
  } catch {}
}

export function leerPendientesLocalesApplePay() {
  try {
    const raw = localStorage.getItem(PENDING_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => item && item.id) : [];
  } catch {
    return [];
  }
}

export function encolarPagoLocalApplePay(tx) {
  if (!tx || !tx.id) return tx;
  try {
    const prev = leerPendientesLocalesApplePay();
    const filtered = prev.filter((item) => item.id !== tx.id);
    localStorage.setItem(PENDING_LOCAL_KEY, JSON.stringify([tx, ...filtered].slice(0, 50)));
  } catch {}
  return tx;
}

export function eliminarPendientesLocalesApplePay(ids = []) {
  const idSet = new Set((Array.isArray(ids) ? ids : []).filter(Boolean).map(String));
  if (idSet.size === 0) return;
  try {
    const prev = leerPendientesLocalesApplePay();
    const next = prev.filter((item) => !idSet.has(String(item.id)));
    localStorage.setItem(PENDING_LOCAL_KEY, JSON.stringify(next));
  } catch {}
}

export function simularPagoLocalApplePay({
  monto = 1500,
  moneda = "DOP",
  comercio = "Texaco (Prueba Apple Pay)",
  tarjeta = "",
  categoria = "",
} = {}) {
  const parsedAmount = parseMontoApplePayCliente(monto, moneda) || { amount: 1500, currency: "DOP" };
  const comercioClean = String(comercio || "Texaco (Prueba Apple Pay)").trim().slice(0, 120);
  const tarjetaClean = String(tarjeta || "").trim().slice(0, 80);
  const tx = {
    id: `ap-local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    monto: parsedAmount.amount,
    moneda: parsedAmount.currency,
    comercio: comercioClean,
    tarjeta: tarjetaClean,
    categoriaSugerida: inferirCategoriaComercioCliente(comercioClean, categoria),
    fecha: fechaStrEnZona(new Date()),
    notas: "Simulación desde Configuración",
    origen: "apple-pay-url",
    createdAt: new Date().toISOString(),
  };
  return encolarPagoLocalApplePay(tx);
}

async function getAuthHeaders() {
  if (!auth.currentUser && typeof auth.authStateReady === "function") {
    try {
      await auth.authStateReady();
    } catch {}
  }
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Inicia sesión para gestionar el atajo de Apple Pay.");
  }
  const token = await user.getIdToken();
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

async function fetchShortcutJson(path, options = {}) {
  const headers = await getAuthHeaders();
  let res;
  try {
    res = await fetch(buildApiUrl(path), {
      cache: "no-store",
      ...options,
      headers: { ...headers, ...(options.headers || {}) },
    });
  } catch {
    const err = new Error("No se pudo conectar con el servidor de Smart Finance.");
    err.code = "SHORTCUT_BACKEND_UNAVAILABLE";
    throw err;
  }

  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    const err = new Error(
      "Este enlace estático no tiene el servidor de atajos activo. Usa el modo Directo (Abrir URL) o conecta tu servidor."
    );
    err.code = "SHORTCUT_BACKEND_UNAVAILABLE";
    throw err;
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    const err = new Error(data?.error || `Error del servidor (HTTP ${res.status}).`);
    if (res.status === 404 || res.status === 405) {
      err.code = "SHORTCUT_BACKEND_UNAVAILABLE";
    }
    throw err;
  }
  return data;
}

export async function obtenerEstadoApplePayShortcut() {
  return fetchShortcutJson("/api/shortcuts/status", { method: "GET" });
}

export async function generarTokenApplePayShortcut() {
  return fetchShortcutJson("/api/shortcuts/token", { method: "POST" });
}

export async function revocarTokenApplePayShortcut() {
  return fetchShortcutJson("/api/shortcuts/token", { method: "DELETE" });
}

export async function obtenerPendientesApplePayShortcut() {
  return fetchShortcutJson("/api/shortcuts/pendientes", { method: "GET" });
}

export async function confirmarPendientesApplePayShortcut(ids = []) {
  if (!Array.isArray(ids) || ids.length === 0) return { ok: true, confirmedCount: 0 };
  return fetchShortcutJson("/api/shortcuts/pendientes/confirmar", {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
}

export async function enviarPruebaApplePayShortcut({
  monto = 1500,
  comercio = "Texaco (Prueba Apple Pay)",
  tarjeta = "",
  categoria = "",
} = {}) {
  return fetchShortcutJson("/api/shortcuts/prueba", {
    method: "POST",
    body: JSON.stringify({ monto, comercio, tarjeta, categoria }),
  });
}

export function parseMontoApplePayCliente(rawMonto, rawMoneda = "") {
  let currency = "DOP";
  const mHint = String(rawMoneda || "").trim().toUpperCase();
  if (mHint === "USD" || mHint === "US$") currency = "USD";

  if (typeof rawMonto === "number") {
    const abs = Math.abs(rawMonto);
    if (!Number.isFinite(abs) || abs <= 0 || abs > 10_000_000) return null;
    return { amount: Math.round(abs * 100) / 100, currency };
  }

  const str = String(rawMonto || "").trim();
  if (!str) return null;
  if (/\b(USD|US\$)\b/i.test(str) && !/\b(DOP|RD\$)\b/i.test(str)) {
    currency = "USD";
  }

  let cleaned = str.replace(/[^0-9.,]/g, "");
  if (!cleaned) return null;

  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (lastComma > -1) {
    const decimals = cleaned.length - lastComma - 1;
    cleaned = decimals === 2 || decimals === 1 ? cleaned.replace(",", ".") : cleaned.replace(/,/g, "");
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 10_000_000) return null;
  return { amount: Math.round(parsed * 100) / 100, currency };
}

export function inferirCategoriaComercioCliente(comercio = "", categoriaManual = "") {
  const manual = String(categoriaManual || "").trim();
  if (manual) return manual;

  const text = normBankLinkText(comercio);
  if (!text) return "Otro variable";

  if (/(texaco|shell|sunix|totalenergies|total |sigma|next |isla |esso|nativa|petromovil|combustible|gasolin|estacion|chevron|mobil|exxon|fuel|gas )/.test(text)) {
    return "Combustible";
  }
  if (/(parqueo|estacionamiento|parking|peaje|rd vial|paso rapido)/.test(text)) {
    return "Estacionamiento";
  }
  if (/(uber(?!\s*eats)|didi|indrive|cabify|taxi|metro|teleferico|transporte)/.test(text)) {
    return "Transporte";
  }
  if (/(farmacia|carol|gbc|hidalgos|medicar|clinica|hospital|laboratorio|referencia|amadita|odonto|dental|doctor|medico|salud)/.test(text)) {
    return "Salud";
  }
  if (/(bravo|sirena|jumbo|nacional|pricesmart|ole |iberia|supermercado|colmado|mercado|ikea|ochoa|bellon|ferreteria|amazon|ebay|shein|walmart)/.test(text)) {
    return "Compras";
  }
  if (/(restaurante|el nido|cafe|coffee|starbucks|mcdonald|burger|pizza|wendy|kfc|taco|sushi|bistro|panaderia|heladeria|pedidosya|uber eats|ubereats|domino|papa john|chilis|friday|pollo|comida|grill)/.test(text)) {
    return "Alimentación";
  }
  if (/(cine|caribbean cinemas|netflix|spotify|disney|hbo|apple com|steam|playstation|xbox|teatro|concierto)/.test(text)) {
    return "Entretenimiento";
  }
  if (/(zara|bershka|pull|nike|adidas|ropa|zapateria|calzado|boutique)/.test(text)) {
    return "Ropa";
  }
  if (/(edesur|edenorte|edeeste|claro|altice|viva|caasd|internet|electricidad)/.test(text)) {
    return "Servicios";
  }
  return "Otro variable";
}

/**
 * Captura una transacción enviada mediante enlace directo (?applepay=1&monto=...&comercio=...&tarjeta=...)
 * y limpia los parámetros de la barra de dirección para evitar duplicados al recargar.
 */
export function capturarApplePayDesdeUrl() {
  if (typeof window === "undefined") return null;
  try {
    const url = new URL(window.location.href);
    const flag = (url.searchParams.get("applepay") || "").trim().toLowerCase();
    if (flag !== "1" && flag !== "true") return null;

    const rawMonto =
      url.searchParams.get("monto") ||
      url.searchParams.get("amount") ||
      url.searchParams.get("importe") ||
      "";
    const rawMoneda = url.searchParams.get("moneda") || url.searchParams.get("currency") || "";
    const parsedAmount = parseMontoApplePayCliente(rawMonto, rawMoneda);

    const comercio = (
      url.searchParams.get("comercio") ||
      url.searchParams.get("merchant") ||
      url.searchParams.get("negocio") ||
      ""
    )
      .trim()
      .slice(0, 120);
    const tarjeta = (
      url.searchParams.get("tarjeta") ||
      url.searchParams.get("card") ||
      url.searchParams.get("pase") ||
      ""
    )
      .trim()
      .slice(0, 80);
    const categoriaManual = (
      url.searchParams.get("categoria") ||
      url.searchParams.get("category") ||
      ""
    )
      .trim()
      .slice(0, 60);
    const fechaRaw = (url.searchParams.get("fecha") || url.searchParams.get("date") || "").trim();
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(fechaRaw) ? fechaRaw : fechaStrEnZona(new Date());

    // Limpiar parámetros de la URL inmediatamente
    ["applepay", "monto", "amount", "importe", "moneda", "currency", "comercio", "merchant", "negocio", "tarjeta", "card", "pase", "categoria", "category", "fecha", "date"].forEach(
      (k) => url.searchParams.delete(k)
    );
    window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);

    if (!parsedAmount) return null;

    const capturedTx = {
      id: `ap-url-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      monto: parsedAmount.amount,
      moneda: parsedAmount.currency,
      comercio: comercio || "Pago con Apple Pay",
      tarjeta,
      categoriaSugerida: inferirCategoriaComercioCliente(comercio, categoriaManual),
      fecha,
      notas: "",
      origen: "apple-pay-url",
      createdAt: new Date().toISOString(),
    };
    return encolarPagoLocalApplePay(capturedTx);
  } catch {
    return null;
  }
}

export function resolverCategoriaParaUsuario(categoriaSugerida, categoriasGasto = [], comercio = "") {
  const todasUsuario = (Array.isArray(categoriasGasto) ? categoriasGasto : [])
    .map((c) => (typeof c === "string" ? c : c?.nombre))
    .filter(Boolean);

  const sugeridaNorm = normBankLinkText(categoriaSugerida);
  const comercioNorm = normBankLinkText(comercio);

  // 1. Coincidencia exacta con categoría del usuario
  const exacta = todasUsuario.find((n) => normBankLinkText(n) === sugeridaNorm);
  if (exacta) return exacta;

  // 2. Si el comercio es supermercado y el usuario tiene categoría "Supermercado"
  if (/(bravo|sirena|jumbo|nacional|pricesmart|ole |iberia|supermercado)/.test(comercioNorm)) {
    const superCat = todasUsuario.find((n) => normBankLinkText(n).includes("supermercado"));
    if (superCat) return superCat;
  }

  // 3. Si es combustible y el usuario tiene "Gasolina" o "Combustible"
  if (sugeridaNorm === "combustible") {
    const gasCat = todasUsuario.find((n) => /(combustible|gasolina)/.test(normBankLinkText(n)));
    if (gasCat) return gasCat;
  }

  // 4. Coincidencia parcial con categorías del usuario
  const parcial = todasUsuario.find(
    (n) => normBankLinkText(n).includes(sugeridaNorm) || sugeridaNorm.includes(normBankLinkText(n))
  );
  if (parcial) return parcial;

  // 5. Respaldo contra las categorías estándar de la app
  const baseAll = [...GASTO_CATS_VARIABLE, ...GASTO_CATS_FIJO];
  const baseExact = baseAll.find((n) => normBankLinkText(n) === sugeridaNorm);
  return baseExact || "Otro variable";
}

export function encontrarTarjetaParaApplePay(tarjetaTexto = "", tarjetas = [], tarjetaDefaultId = "") {
  const activas = (Array.isArray(tarjetas) ? tarjetas : []).filter((t) => t && t.estado !== "Inactiva" && t.estado !== "Cancelada");
  if (activas.length === 0) return null;

  const raw = String(tarjetaTexto || "").trim();
  if (raw) {
    const u4 = extractLast4FromText(raw);
    if (u4) {
      const porU4 = activas.find((t) => String(t.ultimos4 || "").trim() === u4);
      if (porU4) return porU4;
    }

    const rawNorm = normBankLinkText(raw);
    const porNombre = activas.find((t) => {
      const nNombre = normBankLinkText(t.nombre);
      const nEntidad = normBankLinkText(t.entidadName);
      return (
        (nNombre && (rawNorm.includes(nNombre) || nNombre.includes(rawNorm))) ||
        (nEntidad && nEntidad.length >= 4 && rawNorm.includes(nEntidad))
      );
    });
    if (porNombre) return porNombre;
  }

  if (tarjetaDefaultId) {
    const def = activas.find((t) => t.id === tarjetaDefaultId);
    if (def) return def;
  }

  return null;
}

export function construirPayloadMovimientoApplePay(
  tx,
  { tarjetas = [], categoriasGasto = [], tarjetaDefaultId = "", categoriaOverride = "", tarjetaIdOverride = "" } = {}
) {
  const fecha = tx?.fecha || fechaStrEnZona(new Date());
  const categoriaFinal = categoriaOverride
    ? categoriaOverride
    : resolverCategoriaParaUsuario(tx?.categoriaSugerida || "Otro variable", categoriasGasto, tx?.comercio || "");

  const clasificacion = GASTO_CATS_FIJO.includes(categoriaFinal) ? "Fijo" : "Variable";

  const tarjetaObj = tarjetaIdOverride
    ? (tarjetas || []).find((t) => t.id === tarjetaIdOverride) || null
    : encontrarTarjetaParaApplePay(tx?.tarjeta || "", tarjetas, tarjetaDefaultId);

  const tarjetaValidaParaCategoria =
    tarjetaObj && categoriaPermitidaEnTarjeta(tarjetaObj, categoriaFinal) ? tarjetaObj : null;

  const esCredito = Boolean(tarjetaValidaParaCategoria);
  const monedaTarjeta = esCredito
    ? tx?.moneda === "USD" && tarjetaValidaParaCategoria.tieneMonedaSecundaria
      ? "USD"
      : "RDS"
    : null;

  const fechaPagoTarjeta = esCredito
    ? calcularFechaPagoTarjeta(tarjetaValidaParaCategoria, fecha)?.fechaPagoStr || null
    : null;

  const partesDesc = [tx?.comercio || "Pago con Apple Pay", "Apple Pay"];
  if (!esCredito && tx?.tarjeta) {
    partesDesc.push(tx.tarjeta);
  }
  const description = partesDesc.join(" · ");

  return {
    type: "Gasto",
    category: categoriaFinal,
    amount: Number(tx?.monto) || 0,
    description,
    date: fecha,
    clasificacion,
    metodoPago: esCredito ? "Tarjeta de crédito" : "Débito",
    entidadId: esCredito ? tarjetaValidaParaCategoria.entidadId || null : null,
    entidadName: esCredito ? tarjetaValidaParaCategoria.entidadName || "" : "",
    tarjetaId: esCredito ? tarjetaValidaParaCategoria.id : null,
    tarjetaNombre: esCredito ? tarjetaValidaParaCategoria.nombre || "" : "",
    monedaTarjeta,
    fechaPagoTarjeta,
    origen: "rapido",
  };
}
