// Servidor MCP remoto (Streamable HTTP + OAuth 2.1 con PKCE) de SOLO LECTURA
// para conectar SmartFinance en tiempo real con Claude (web, escritorio y móvil).

const crypto = require("crypto");
const { descargarYGuardarImagenProducto } = require("./mcpCatalogoImagenes");
const { construirFuentesIngresoMcp } = require("./fuentesIngreso");
const { construirContactosEntidades } = require("./contactosEntidades");
const { esMetodoTarjetaCredito } = require("./gastoConTarjeta");
const {
  CAMPOS_TARJETA_MONEDA,
  MONEDAS_TARJETA,
  numeroTarjeta,
  esFechaReal,
  esPagoDeTarjeta,
  sumarPagosTarjeta,
  calcularBalanceTarjeta,
  aplicarBalancesTarjetas,
  fechaCorteParaRegistrar,
  proximasFechasTarjeta,
  calcularCorteTarjeta,
  fechaPagoDeConsumo,
  construirLineasTarjetas,
} = require("./tarjetaBalance");

class McpStructuredError extends Error {
  constructor(message, payload = null) {
    super(message);
    this.name = "McpStructuredError";
    this.payload = payload;
  }
}

const ALLOWED_EMAIL = "iventuramena@gmail.com";
const MCP_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hora
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días
const AUTH_CODE_TTL_MS = 5 * 60 * 1000; // 5 minutos
const CSRF_NONCE_TTL_MS = 10 * 60 * 1000; // 10 minutos
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const RATE_LIMIT_MAX_ATTEMPTS = 5;

const ALLOWED_CORS_ORIGINS = new Set([
  "https://claude.ai",
  "https://claude.com",
  "https://finance-6e127.web.app",
  "https://finance-6e127.firebaseapp.com",
  "https://inelsonv.github.io",
]);

function sha256Hex(value) {
  return crypto.createHash("sha256").update(String(value || "")).digest("hex");
}

function sha256Base64Url(value) {
  return crypto.createHash("sha256").update(String(value || "")).digest("base64url");
}

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPasswordScrypt(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(plain), salt, 64).toString("hex");
  return { salt, hash: derived };
}

function verifyPasswordScrypt(plain, salt, expectedHash) {
  if (!plain || !salt || !expectedHash) return false;
  try {
    const derived = crypto.scryptSync(String(plain), String(salt), 64).toString("hex");
    return timingSafeEqualStr(derived, String(expectedHash));
  } catch {
    return false;
  }
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isAllowedRedirectUri(uri) {
  if (typeof uri !== "string" || !uri.trim() || uri.length > 512) return false;
  try {
    const parsed = new URL(uri);
    if (
      parsed.protocol === "https:" &&
      (parsed.hostname === "claude.ai" || parsed.hostname === "claude.com") &&
      (parsed.pathname === "/api/mcp/auth_callback" || parsed.pathname.startsWith("/api/mcp/"))
    ) {
      return true;
    }
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function resolvePublicBase(req) {
  const rawHost = String(req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim().toLowerCase();
  const isTrustedHost =
    rawHost === "finance-6e127.web.app" ||
    rawHost === "finance-6e127.firebaseapp.com" ||
    rawHost.endsWith(".cloudfunctions.net") ||
    rawHost.endsWith(".a.run.app") ||
    rawHost.startsWith("localhost:") ||
    rawHost.startsWith("127.0.0.1:");

  const host = isTrustedHost ? rawHost : "finance-6e127.web.app";
  const proto = host.startsWith("localhost:") || host.startsWith("127.0.0.1:") ? "http" : "https";
  const origin = `${proto}://${host}`;
  const isDirectFunctionHost = host.endsWith(".cloudfunctions.net");
  const basePrefix = isDirectFunctionHost ? "/mcpServer" : "";
  return { origin, baseUrl: `${origin}${basePrefix}` };
}

function applyCors(req, res) {
  const origin = String(req.get("origin") || "").trim();
  if (ALLOWED_CORS_ORIGINS.has(origin)) {
    res.set("Access-Control-Allow-Origin", origin);
    res.set("Vary", "Origin");
  }
  res.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version");
  res.set("Access-Control-Expose-Headers", "WWW-Authenticate, Mcp-Session-Id");
}

function fmtRD(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return `RD$${v.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fechaActualRD() {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Santo_Domingo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const y = Number(parts.find((p) => p.type === "year")?.value);
    const m = Number(parts.find((p) => p.type === "month")?.value);
    const d = Number(parts.find((p) => p.type === "day")?.value);
    if (y && m && d) {
      const mm = String(m).padStart(2, "0");
      const dd = String(d).padStart(2, "0");
      return { year: y, month: m, day: d, fechaStr: `${y}-${mm}-${dd}`, mesPrefix: `${y}-${mm}` };
    }
  } catch {
    // Fallback
  }
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const d = now.getUTCDate();
  const mm = String(m).padStart(2, "0");
  const dd = String(d).padStart(2, "0");
  return { year: y, month: m, day: d, fechaStr: `${y}-${mm}-${dd}`, mesPrefix: `${y}-${mm}` };
}

function diasHastaDiaMes(diaPago, today) {
  const diaNum = parseInt(diaPago, 10);
  if (!Number.isFinite(diaNum) || diaNum < 1 || diaNum > 31) return null;
  const daysInThisMonth = new Date(today.year, today.month, 0).getDate();
  const targetDay = Math.min(diaNum, daysInThisMonth);
  let diff = targetDay - today.day;
  if (diff < 0) {
    const nextMonth = today.month === 12 ? 1 : today.month + 1;
    const nextYear = today.month === 12 ? today.year + 1 : today.year;
    const daysInNextMonth = new Date(nextYear, nextMonth, 0).getDate();
    const nextTargetDay = Math.min(diaNum, daysInNextMonth);
    diff = Math.round(
      (new Date(nextYear, nextMonth - 1, nextTargetDay) - new Date(today.year, today.month - 1, today.day)) / 86400000
    );
  }
  return diff;
}

function calcularSaldoCuenta(cuenta, movimientos, prestamos) {
  let saldo = Number(cuenta?.saldoInicial) || 0;
  const desembolsosRegistrados = new Set();

  for (const m of movimientos || []) {
    if (!m) continue;
    const monto = Number(m.amount) || 0;
    if (monto <= 0) continue;

    if ((m.category === "Desembolso de préstamo" || m.type === "Desembolso") && m.prestamoId) {
      desembolsosRegistrados.add(m.prestamoId);
    }

    const esAporteTipoCuenta = m.cuentaId === cuenta.id && cuenta.tipo && m.category === cuenta.tipo;
    const esDesembolso =
      m.cuentaId === cuenta.id && (m.category === "Desembolso de préstamo" || m.type === "Desembolso");
    const esIngreso = m.cuentaId === cuenta.id && m.type === "Ingreso";
    const esTransfEntrada = m.type === "Transferencia" && m.cuentaDestinoId === cuenta.id;

    if (esAporteTipoCuenta || esDesembolso || esIngreso || esTransfEntrada) {
      saldo += monto;
    }

    const esOrigenPago = m.cuentaOrigenId === cuenta.id;
    const esDebitoDirecto =
      m.cuentaId === cuenta.id &&
      m.type === "Gasto" &&
      m.category !== cuenta.tipo &&
      m.category !== "Desembolso de préstamo";

    if (esOrigenPago || esDebitoDirecto) {
      // Al pagar dólares de una tarjeta, de la cuenta salen pesos (montoCuentaOrigen).
      saldo -= esOrigenPago && Number(m.montoCuentaOrigen) > 0 ? Number(m.montoCuentaOrigen) : monto;
    }
  }

  for (const p of prestamos || []) {
    if (!p || desembolsosRegistrados.has(p.id)) continue;
    const monto = Number(p.montoAprobado || p.monto) || 0;
    if (monto <= 0) continue;
    const apuntaPorDestino =
      p.cuentaDestinoId === cuenta.id &&
      p.acreditarEnCuenta !== false &&
      !(p.estado === "Pagado" && p.acreditarEnCuenta !== true);
    const apuntaLegacy = p.cuentaDesembolsoId === cuenta.id && p.sumarDesembolsoACuenta;
    if (apuntaPorDestino || apuntaLegacy) {
      saldo += monto;
    }
  }

  return Math.round(saldo * 100) / 100;
}

function isValidYmd(str) {
  return typeof str === "string" && /^\d{4}-\d{2}-\d{2}$/.test(str);
}

function isValidYm(str) {
  return typeof str === "string" && /^\d{4}-\d{2}$/.test(str);
}

function normalizarTexto(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function sanitizeText(val, maxLen = 200) {
  return String(val ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function isSafeFirestoreKey(str) {
  if (typeof str !== "string") return false;
  const trimmed = str.trim();
  if (!trimmed || trimmed.length > 80) return false;
  if (trimmed === "__proto__" || trimmed === "constructor" || trimmed === "prototype") return false;
  if (trimmed.includes(".") || trimmed.includes("/") || trimmed.includes("~") || trimmed.includes("*")) return false;
  return true;
}

function parsePositiveAmount(val, label = "monto") {
  const num = typeof val === "number" ? val : Number(String(val ?? "").replace(/,/g, "").trim());
  if (!Number.isFinite(num) || num <= 0 || num > 50000000) {
    throw new Error(`El ${label} debe ser un número positivo válido (entre 0.01 y 50,000,000).`);
  }
  return Math.round(num * 100) / 100;
}

function parseNonNegativeAmount(val, label = "monto") {
  const num = typeof val === "number" ? val : Number(String(val ?? "").replace(/,/g, "").trim());
  if (!Number.isFinite(num) || num < 0 || num > 50000000) {
    throw new Error(`El ${label} debe ser un número mayor o igual a 0 (máximo 50,000,000).`);
  }
  return Math.round(num * 100) / 100;
}

const ALLOWED_METODOS_PAGO = new Set([
  "Efectivo",
  "Transferencia",
  "Tarjeta de crédito",
  "Tarjeta de débito",
  "Descuento Nómina",
]);

function normalizarMetodoPago(raw, fallback = "Efectivo") {
  const t = normalizarTexto(raw);
  if (!t) return fallback;
  if (t.includes("credito") || t.includes("tc")) return "Tarjeta de crédito";
  if (t.includes("debito") || t.includes("td")) return "Tarjeta de débito";
  if (t.includes("transfer")) return "Transferencia";
  if (t.includes("nomina")) return "Descuento Nómina";
  if (t.includes("efectivo") || t.includes("cash")) return "Efectivo";
  return ALLOWED_METODOS_PAGO.has(raw) ? raw : fallback;
}

function findByIdOrName(list, query, nameFields = ["nombre", "alias", "name"]) {
  const q = sanitizeText(query, 120);
  if (!q) return null;
  const byId = (list || []).find((item) => item && item.id === q);
  if (byId) return byId;
  const qNorm = normalizarTexto(q);
  const exact = (list || []).find((item) =>
    nameFields.some((f) => item && item[f] && normalizarTexto(item[f]) === qNorm)
  );
  if (exact) return exact;
  const partial = (list || []).find((item) => {
    const combined = nameFields
      .map((f) => (item && item[f] ? String(item[f]) : ""))
      .join(" ");
    return combined && normalizarTexto(combined).includes(qNorm);
  });
  return partial || null;
}

function resolverPeriodoQuincena(args, hoy, diasCobro) {
  const dia1 = Number(diasCobro?.dia1) || 15;
  const defaultQuincena = hoy.day <= dia1 ? "Q1" : "Q2";
  const year = args?.anio != null ? parseInt(args.anio, 10) : hoy.year;
  const month = args?.mes != null ? parseInt(args.mes, 10) : hoy.month;
  const quincenaRaw = String(args?.quincena || defaultQuincena).trim().toUpperCase();
  const quincena = quincenaRaw === "Q1" || quincenaRaw === "Q2" ? quincenaRaw : defaultQuincena;

  if (!Number.isInteger(year) || year < 2020 || year > 2040) {
    throw new Error("El año debe estar entre 2020 y 2040.");
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error("El mes debe estar entre 1 y 12.");
  }
  return {
    year,
    month,
    quincena,
    periodoKey: `${year}-${month}-${quincena}`,
  };
}

const SIN_REGISTRAR = "sin registrar";

function calcularFechaPagoTarjetaSimple(tarjeta, fechaConsumoStr) {
  return fechaPagoDeConsumo({ date: fechaConsumoStr }, tarjeta);
}

function fmtMonedaTarjeta(moneda, n) {
  return moneda === "USD" ? fmtRD(n).replace("RD$", "US$") : fmtRD(n);
}

function datosTarjetaEnMoneda(tarjeta, moneda, movimientos) {
  const c = CAMPOS_TARJETA_MONEDA[moneda];
  const dato = (v) => v ?? SIN_REGISTRAR;
  const balance = calcularBalanceTarjeta(tarjeta, moneda, movimientos);
  const corte = calcularCorteTarjeta(tarjeta, moneda, movimientos);
  const origenes = { registrado: "registrado por ti", sincronizado: "sincronizado", calculado: "calculado" };
  return {
    limiteAprobado: dato(numeroTarjeta(tarjeta[c.limite])),
    balanceALaFecha: dato(balance.monto),
    fechaBalance: dato(balance.fecha),
    origenBalance: origenes[balance.origen] || SIN_REGISTRAR,
    ...(balance.base !== null
      ? {
          balanceBase: balance.base,
          origenBalanceBase: origenes[balance.origenBase],
          registradoPor: dato(balance.registradoPor),
          consumosDespuesDelBalance: balance.consumosPosteriores,
          pagosDespuesDelBalance: balance.pagosPosteriores,
        }
      : {}),
    balanceAlCorte: dato(corte?.monto),
    fechaBalanceCorte: dato(corte?.fechaCorte),
    vencimientoBalanceCorte: dato(corte?.vencimiento),
    pagoMinimo: dato(numeroTarjeta(tarjeta[c.pagoMinimo])),
    pagadoDelCorte: dato(corte?.pagado),
    faltaPorPagarDelCorte: dato(corte?.faltante),
    estadoDelCorte: dato(corte?.estado),
    consumosDespuesDelCorte: dato(corte?.consumosPosteriores),
  };
}

// Datos completos de una tarjeta, con pesos y dólares por separado.
function formatearTarjetaMcp(tarjeta, movimientos, hoy) {
  const proximas = proximasFechasTarjeta(tarjeta, hoy.fechaStr);
  const ultimos4 = String(tarjeta.ultimos4 || "").replace(/\D/g, "").slice(-4);
  return {
    id: tarjeta.id,
    nombre: tarjeta.alias || tarjeta.nombre || "Tarjeta",
    ultimos4: ultimos4 || SIN_REGISTRAR,
    diaDeCorte: numeroTarjeta(tarjeta.fechaCorte) ?? SIN_REGISTRAR,
    diaDePago: numeroTarjeta(tarjeta.fechaPago) ?? SIN_REGISTRAR,
    proximaFechaCorte: proximas.corte.fecha ?? SIN_REGISTRAR,
    origenProximaFechaCorte: proximas.corte.origen,
    proximoVencimientoPago: proximas.pago.fecha ?? SIN_REGISTRAR,
    origenProximoVencimientoPago: proximas.pago.origen,
    tasaInteresAnual: numeroTarjeta(tarjeta.tasaInteres) ?? SIN_REGISTRAR,
    manejaDolares: Boolean(tarjeta.tieneMonedaSecundaria),
    pesos: datosTarjetaEnMoneda(tarjeta, "RD", movimientos),
    dolares: datosTarjetaEnMoneda(tarjeta, "USD", movimientos),
  };
}

// Líneas de tarjetas del checklist, iguales a las de la app. El corte en dólares
// va en US$ con total aparte; lo demás se expresa en pesos como en la app.
function construirRubrosTarjetasChecklistMcp({ tarjetas, movimientos, checkItems, periodo, diasCobro, tipoCambio }) {
  const lineas = construirLineasTarjetas({
    tarjetas: aplicarBalancesTarjetas(tarjetas, movimientos),
    movimientos,
    periodo,
    clasificar: (f) => clasificarFechaMcp(f, diasCobro),
    tipoCambio,
  });
  const rubros = [];
  for (const l of lineas) {
    const saved = checkItems[l.key] || {};
    if (saved.eliminado === true) continue;
    const comun = {
      itemKey: l.key,
      tipo: "tarjeta",
      nombre: l.nombre,
      tarjetaId: l.tarjetaId,
      linea: l,
    };
    if (l.tipoLinea === "corte") {
      const pagado = l.estadoPago === "pagado";
      rubros.push({
        ...comun,
        moneda: l.moneda === "USD" ? "USD" : "RD",
        montoPresupuestado: l.monto,
        pagado,
        esPagoParcial: l.estadoPago === "parcial",
        estado: pagado ? "pagado" : l.estadoPago === "parcial" ? "pago parcial" : "pendiente",
        montoPagado: Math.min(l.montoPagado, l.monto),
        montoFaltante: l.montoFaltante,
        pagoMinimo: l.pagoMinimo ?? SIN_REGISTRAR,
        ...(l.abonoPresupuestado ? { abonoPresupuestadoEnPesos: l.abonoPresupuestado } : {}),
        fechaCorte: l.fechaCorte,
        fechaVencimiento: l.fechaVencimiento,
        movimientoIds: l.movimientoIds,
        metodoPago: saved.metodoPago || l.metodoDefault || null,
      });
      continue;
    }
    const monto = Math.round((saved.montoOverride != null ? Number(saved.montoOverride) || 0 : l.monto) * 100) / 100;
    if (monto <= 0) continue;
    rubros.push({
      ...comun,
      moneda: "RD",
      montoPresupuestado: monto,
      ...(l.montoOriginalUSD ? { montoOriginalUSD: l.montoOriginalUSD } : {}),
      pagado: Boolean(saved.pagado),
      montoPagado: saved.pagado ? Number(saved.montoPagado ?? monto) : 0,
      metodoPago: saved.metodoPago || l.metodoDefault || null,
    });
  }
  return rubros;
}

// Datos que nunca se aceptan de una tarjeta. El error no repite el valor.
function rechazarDatosSensiblesTarjeta(args) {
  for (const [k, v] of Object.entries(args)) {
    const clave = normalizarTexto(k).replace(/[^a-z0-9]/g, "");
    if (/^(numero|numerotarjeta|numerocompleto|tarjeta|pan|cardnumber)$/.test(clave) || /\d{5,}/.test(clave)) {
      throw new Error("No se acepta el número completo de la tarjeta. Envía solo 'ultimos4'. No se guardó nada.");
    }
    if (/cvv|cvc|cvn|cid$|codigo|pin$|clave|security/.test(clave)) {
      throw new Error("No se acepta el código de seguridad ni el PIN de la tarjeta. No se guardó nada.");
    }
    if (/expir|expiry|plastico|caduc|validahasta|^vencimiento$|fechavencimiento/.test(clave)) {
      throw new Error("No se acepta la fecha de expiración de la tarjeta. No se guardó nada.");
    }
    const texto = typeof v === "string" || typeof v === "number" ? String(v) : JSON.stringify(v ?? "");
    if (/\d(?:[\s.\-]?\d){11,}/.test(texto)) {
      throw new Error("El dato enviado parece un número completo de tarjeta. Envía solo 'ultimos4'. No se guardó nada.");
    }
  }
}

const MCP_TOOLS = [
  {
    name: "obtener_resumen_financiero",
    description:
      "Obtiene el panorama financiero en vivo de SmartFinance: ingresos y gastos del mes actual, liquidez total en cuentas, tarjetas activas, estado del plan semanal de combustible y próximos pagos.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "consultar_cuentas_y_saldos",
    description:
      "Devuelve el saldo disponible actual en tiempo real de todas las cuentas bancarias y de efectivo registradas en SmartFinance, junto con la liquidez total.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "consultar_fuentes_ingreso",
    description:
      "Consulta de solo lectura de la configuración de nómina y demás fuentes de ingreso: monto por pago, frecuencia, días de pago, bruto mensual, deducciones de ley (AFP, SFS, ISR), neto mensual y por pago, doble sueldo y bonificación con su fecha. Es el ingreso esperado, no el cobrado: para ingresos ya recibidos usa buscar_movimientos. Lo que falta aparece como 'sin registrar'. No modifica ningún dato.",
    inputSchema: {
      type: "object",
      properties: {
        incluirInactivas: {
          type: "boolean",
          description: "Opcional. true para incluir también las fuentes inactivas (no suman a los totales). Por defecto false.",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "consultar_contactos_entidades",
    description:
      "Consulta de solo lectura del contacto de las entidades registradas (bancos, financieras, comercios, ej. Ochoa Finauto): teléfono, enlace de WhatsApp, dirección, enlace de pago, si tiene activos los avisos de pago y sus préstamos activos. Úsala para preparar un aviso de pago. No envía mensajes: entrega el texto y el enlace para que el usuario lo envíe. El enlace se arma con el teléfono guardado, sin comprobar que tenga WhatsApp. Si avisosWhatsappActivos es false, el usuario pausó los avisos de esa entidad: pregúntale antes de prepararle uno. Lo que falta aparece como 'sin registrar'.",
    inputSchema: {
      type: "object",
      properties: {
        nombre: {
          type: "string",
          description: "Opcional. Nombre o parte del nombre de la entidad (sin importar acentos ni mayúsculas).",
        },
        soloConTelefono: {
          type: "boolean",
          description: "Opcional. true para listar solo las entidades con teléfono. Por defecto false.",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "consultar_tarjetas_credito",
    description:
      "Lista las tarjetas de crédito activas con su ID, banco, últimos 4 dígitos, días y próximas fechas de corte y pago, tasa anual y, en pesos y en dólares por separado: límite, balance a la fecha con su fecha y origen, balance al corte, pago mínimo, lo pagado y lo que falta del último corte, y los consumos posteriores al corte. Lo que no está registrado aparece como 'sin registrar', nunca como cero. También los consumos del mes.",
    inputSchema: {
      type: "object",
      properties: {
        mes: {
          type: "string",
          description: "Mes opcional en formato YYYY-MM para calcular los consumos (por defecto el mes actual).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "consultar_plan_combustible",
    description:
      "Consulta el plan semanal de combustible para trabajo: presupuesto mensual, gastado en trabajo vs viajes extra, disponible restante, tarjeta vinculada y cargas del mes.",
    inputSchema: {
      type: "object",
      properties: {
        mes: {
          type: "string",
          description: "Mes opcional en formato YYYY-MM (por defecto el mes actual).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "buscar_movimientos",
    description:
      "Busca y filtra movimientos (gastos, ingresos o transferencias) en vivo por rango de fechas, tipo, categoría, método de pago o texto en la descripción. Devuelve el listado y la suma total.",
    inputSchema: {
      type: "object",
      properties: {
        desde: { type: "string", description: "Fecha inicial YYYY-MM-DD (opcional)." },
        hasta: { type: "string", description: "Fecha final YYYY-MM-DD (opcional)." },
        tipo: {
          type: "string",
          enum: ["Gasto", "Ingreso", "Transferencia"],
          description: "Tipo de movimiento (opcional).",
        },
        categoria: { type: "string", description: "Nombre o parte del nombre de la categoría (opcional)." },
        metodoPago: { type: "string", description: "Método de pago o tarjeta (opcional)." },
        texto: { type: "string", description: "Texto a buscar en descripción, comercio o notas (opcional)." },
        limite: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          description: "Cantidad máxima de movimientos a devolver (por defecto 30, máximo 100).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "consultar_gastos_por_categoria",
    description:
      "Agrupa y suma los gastos por categoría para un mes (YYYY-MM) o rango de fechas, ordenados de mayor a menor con porcentaje y cantidad de registros.",
    inputSchema: {
      type: "object",
      properties: {
        mes: { type: "string", description: "Mes en formato YYYY-MM (por defecto el mes actual)." },
        desde: { type: "string", description: "Fecha inicial YYYY-MM-DD (alternativa a mes)." },
        hasta: { type: "string", description: "Fecha final YYYY-MM-DD (alternativa a mes)." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "consultar_obligaciones_y_pagos",
    description:
      "Consulta préstamos activos, servicios/contratos recurrentes, membresías, seguros y próximos vencimientos ordenados por cercanía.",
    inputSchema: {
      type: "object",
      properties: {
        ventanaDias: {
          type: "integer",
          minimum: 1,
          maximum: 60,
          description: "Días hacia adelante para resaltar próximos pagos (por defecto 15).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "consultar_presupuesto_y_checklist",
    description:
      "Los rubros con conTarjeta: true se pagan con tarjeta de crédito: aparecen en la lista y en totalConTarjeta, pero no suman a totalPresupuestado ni a totalPendiente. Consulta el presupuesto de una quincena (Q1 o Q2) y el estado del checklist de pagos (qué rubros, contratos, préstamos y tarjetas están pagados o pendientes), junto con sus claves exactas para editar o marcar pagos. Incluye 'cuotasOcultas': cuotas de préstamo que aún se deben pero que un dato guardado saca de esta quincena (monto en 0, marca de eliminada o cambio a otra quincena), con préstamo, fecha, monto y motivo exacto; no suman al total y se restauran desde el checklist de la app.",
    inputSchema: {
      type: "object",
      properties: {
        anio: { type: "integer", minimum: 2020, maximum: 2040, description: "Año (por defecto el año actual)." },
        mes: { type: "integer", minimum: 1, maximum: 12, description: "Mes 1-12 (por defecto el mes actual)." },
        quincena: { type: "string", enum: ["Q1", "Q2"], description: "Quincena Q1 o Q2 (por defecto la actual)." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "registrar_gasto_rapido",
    description:
      "Registra un gasto rápido en vivo en SmartFinance (movimientos). Permite indicar monto, categoría, descripción, fecha, método de pago y vincularlo opcionalmente a una cuenta bancaria, tarjeta de crédito o préstamo. Requiere tener activado el permiso de escritura MCP en Configuración.",
    inputSchema: {
      type: "object",
      properties: {
        monto: { type: "number", exclusiveMinimum: 0, description: "Monto del gasto en RD$ (o USD si monedaTarjeta es USD)." },
        categoria: { type: "string", description: "Categoría del gasto (ej. Supermercado, Comida, Transporte, Pago de tarjeta, Pago de préstamo)." },
        descripcion: { type: "string", description: "Descripción o comercio del gasto." },
        fecha: { type: "string", description: "Fecha YYYY-MM-DD (por defecto hoy en República Dominicana)." },
        metodoPago: {
          type: "string",
          enum: ["Efectivo", "Transferencia", "Tarjeta de crédito", "Tarjeta de débito", "Descuento Nómina"],
          description: "Método de pago (si indicas tarjeta de crédito se asigna automáticamente 'Tarjeta de crédito').",
        },
        cuenta: { type: "string", description: "ID o nombre de la cuenta bancaria de donde sale el dinero (opcional)." },
        tarjeta: { type: "string", description: "ID o nombre/alias de la tarjeta de crédito utilizada (opcional)." },
        monedaTarjeta: { type: "string", enum: ["RDS", "USD"], description: "Moneda del consumo en tarjeta (por defecto RDS)." },
        clasificacion: { type: "string", enum: ["Fijo", "Variable"], description: "Clasificación del gasto (opcional)." },
        prestamo: { type: "string", description: "ID, número o concepto del préstamo si es un pago de préstamo (opcional)." },
      },
      required: ["monto", "categoria"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "registrar_ingreso",
    description:
      "Registra un ingreso en vivo en SmartFinance y lo acredita opcionalmente a una cuenta bancaria. Requiere tener activado el permiso de escritura MCP en Configuración.",
    inputSchema: {
      type: "object",
      properties: {
        monto: { type: "number", exclusiveMinimum: 0, description: "Monto del ingreso en RD$." },
        categoria: { type: "string", description: "Categoría del ingreso (por defecto 'Salario')." },
        descripcion: { type: "string", description: "Descripción o concepto del ingreso." },
        fecha: { type: "string", description: "Fecha YYYY-MM-DD (por defecto hoy en RD)." },
        cuenta: { type: "string", description: "ID o nombre de la cuenta bancaria donde entra el dinero (opcional)." },
      },
      required: ["monto"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "registrar_carga_combustible",
    description:
      "Registra una carga de combustible dentro del plan semanal de SmartFinance (trabajo o viaje extra), usando automáticamente la tarjeta vinculada al plan si no se especifica otro método. Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        monto: { type: "number", exclusiveMinimum: 0, description: "Monto de la carga en RD$." },
        tipo: {
          type: "string",
          enum: ["trabajo", "extra"],
          description: "'trabajo' (rutina laboral, por defecto) o 'extra' (viaje personal/extra).",
        },
        fecha: { type: "string", description: "Fecha YYYY-MM-DD (por defecto hoy en RD)." },
        descripcion: { type: "string", description: "Nota opcional (ej. 'Combustible trabajo · Texaco')." },
        tarjeta: { type: "string", description: "ID o nombre de tarjeta (opcional; por defecto usa la tarjeta del plan de combustible)." },
        cuenta: { type: "string", description: "ID o nombre de cuenta si se pagó por transferencia/débito (opcional)." },
        metodoPago: {
          type: "string",
          enum: ["Efectivo", "Transferencia", "Tarjeta de crédito", "Tarjeta de débito"],
          description: "Método de pago (opcional).",
        },
      },
      required: ["monto"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "actualizar_presupuesto",
    description:
      "Coloca o actualiza montos en el presupuesto anual de SmartFinance por año, mes (1-12) y quincena (Q1 o Q2). Soporta actualizar una categoría o varios rubros en lote, así como sobrescribir el presupuesto de una tarjeta, contrato o préstamo. Con 'metodoPago' indica cómo se pagará una categoría en esa quincena: con 'Tarjeta de crédito' sigue visible pero no suma contra el ingreso. Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        anio: { type: "integer", minimum: 2020, maximum: 2040, description: "Año del presupuesto (por defecto el año actual)." },
        mes: { type: "integer", minimum: 1, maximum: 12, description: "Mes 1-12 (por defecto el mes actual)." },
        quincena: { type: "string", enum: ["Q1", "Q2"], description: "Quincena Q1 o Q2 (por defecto la quincena actual)." },
        categoria: { type: "string", description: "Nombre de la categoría a actualizar (si solo actualizas un rubro)." },
        monto: { type: "number", minimum: 0, description: "Monto presupuestado en RD$ (0 para dejarlo vacío)." },
        tipoObjetivo: {
          type: "string",
          enum: ["categoria", "tarjeta", "contrato", "prestamo"],
          description: "Tipo de rubro a presupuestar (por defecto 'categoria').",
        },
        moneda: { type: "string", enum: ["RD", "USD"], description: "Solo aplica si tipoObjetivo es 'tarjeta' (por defecto 'RD')." },
        metodoPago: {
          type: "string",
          enum: ["Efectivo", "Transferencia", "Tarjeta de crédito", "Descuento Nómina"],
          description: "Opcional, solo para una categoría (sin 'cambios'): método con que se pagará en esa quincena. Se puede enviar sin 'monto' para no cambiarlo.",
        },
        porDefecto: {
          type: "boolean",
          description: "Opcional. Con true, guarda 'metodoPago' como método por defecto de la categoría en todas las quincenas, en vez de una sola. No cambia montos ni las quincenas donde ya se eligió otro método.",
        },
        cambios: {
          type: "array",
          maxItems: 25,
          description: "Lista opcional de varios cambios de categorías en lote para la misma quincena.",
          items: {
            type: "object",
            properties: {
              categoria: { type: "string" },
              monto: { type: "number", minimum: 0 },
              mes: { type: "integer", minimum: 1, maximum: 12 },
              quincena: { type: "string", enum: ["Q1", "Q2"] },
            },
            required: ["categoria", "monto"],
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "marcar_pago_checklist",
    description:
      "Marca (o desmarca) un ítem como pagado en el checklist de pagos de una quincena y, por defecto, registra el movimiento de gasto vinculado exactamente igual que el botón de pago de SmartFinance. Usa consultar_presupuesto_y_checklist primero si necesitas ver los nombres/claves exactas. Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        nombreOClave: {
          type: "string",
          description: "Nombre del rubro/categoría/contrato/préstamo/tarjeta o su itemKey exacto (ej. 'Supermercado', 'Internet', 'prestamo-abc').",
        },
        pagado: { type: "boolean", description: "true para marcar como pagado (por defecto), false para desmarcar." },
        monto: { type: "number", exclusiveMinimum: 0, description: "Monto pagado en RD$, o en US$ si el ítem es un pago de tarjeta en dólares (opcional; si no se indica usa el presupuestado o lo que falta del corte)." },
        montoPesosCuenta: {
          type: "number",
          exclusiveMinimum: 0,
          description: "Solo para pagos de tarjeta en dólares: pesos que salieron de la cuenta (obligatorio si se indica 'cuenta').",
        },
        anio: { type: "integer", minimum: 2020, maximum: 2040, description: "Año de la quincena (por defecto actual)." },
        mes: { type: "integer", minimum: 1, maximum: 12, description: "Mes 1-12 (por defecto actual)." },
        quincena: { type: "string", enum: ["Q1", "Q2"], description: "Quincena Q1 o Q2 (por defecto actual)." },
        metodoPago: {
          type: "string",
          enum: ["Efectivo", "Transferencia", "Tarjeta de crédito", "Tarjeta de débito", "Descuento Nómina"],
          description: "Método de pago (opcional).",
        },
        cuenta: { type: "string", description: "ID o nombre de la cuenta bancaria de origen (opcional)." },
        tarjeta: { type: "string", description: "ID o nombre de la tarjeta de crédito usada para pagar (opcional)." },
        fecha: { type: "string", description: "Fecha del pago YYYY-MM-DD (por defecto hoy en RD)." },
        registrarMovimiento: {
          type: "boolean",
          description: "Si es true (por defecto al marcar pagado), crea también el movimiento en 'movimientos'. Para cuotas de préstamo, marcar como pagada exige un movimiento real enlazado (registrarMovimiento: true o indicar movimientoId).",
        },
        movimientoId: {
          type: "string",
          description: "ID de un movimiento de pago de préstamo existente sin enlazar para vincularlo a esta cuota sin duplicar el movimiento (opcional).",
        },
      },
      required: ["nombreOClave"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "crear_recordatorio_calendario",
    description:
      "Crea un evento o recordatorio financiero en el calendario de SmartFinance (pago, vencimiento, mantenimiento o recordatorio). Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        titulo: { type: "string", description: "Título del recordatorio o evento." },
        fecha: { type: "string", description: "Fecha en formato YYYY-MM-DD." },
        tipo: {
          type: "string",
          enum: ["Pago", "Vencimiento", "Recordatorio", "Mantenimiento", "Tarea", "Otro"],
          description: "Tipo de evento (por defecto 'Pago'). 'Tarea' lo agrega a la lista Mis tareas del calendario, para irla marcando.",
        },
        hora: { type: "string", description: "Hora opcional en formato HH:MM." },
        montoEstimado: { type: "number", minimum: 0, description: "Monto estimado en RD$ (opcional)." },
        categoriaGasto: { type: "string", description: "Categoría de gasto asociada (opcional)." },
        diasAviso: { type: "integer", minimum: 0, maximum: 30, description: "Días de aviso previo (por defecto 1)." },
        notas: { type: "string", description: "Notas adicionales (opcional)." },
      },
      required: ["titulo", "fecha"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "editar_movimiento",
    description:
      "Edita únicamente la descripción y/o la categoría de un movimiento existente en SmartFinance usando su ID (obtenido con buscar_movimientos). Nunca modifica el monto, la fecha ni la cuenta; si se envía alguno de esos campos, rechaza la solicitud. Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID exacto del movimiento a editar (obligatorio)." },
        descripcion: { type: "string", description: "Nueva descripción del movimiento (opcional si se envía categoría)." },
        categoria: { type: "string", description: "Nueva categoría existente en SmartFinance (opcional si se envía descripción)." },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "consultar_catalogo_productos",
    description:
      "Consulta en modo solo lectura el catálogo de productos y precios de SmartFinance. Por defecto devuelve solo productos activos (usa incluirInactivos: true para ver también los desactivados). Permite buscar por nombre (coincidencia parcial), filtrar por categoría y limitar resultados, devolviendo ID, estado activo, nombre, precio, unidad, proveedor/tienda, existencia actual, si tiene imagen y su enlace.",
    inputSchema: {
      type: "object",
      properties: {
        nombre: { type: "string", description: "Texto parcial para buscar por nombre, tienda, proveedor o código de barras (opcional)." },
        categoria: { type: "string", description: "Filtrar por categoría del catálogo (opcional)." },
        incluirInactivos: {
          type: "boolean",
          description: "Si es true, incluye también productos desactivados (por defecto false).",
        },
        limite: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          description: "Máximo de productos a devolver (por defecto 20, máximo 50).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "consultar_ordenes_compra",
    description:
      "Consulta en modo solo lectura las órdenes de compra guardadas en SmartFinance. Permite listar órdenes filtrando por estado y rango de fechas, o consultar el detalle completo de una orden específica por su ID o folio (ej. OC00001), con subtotales y total.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID del documento o folio de una orden específica para ver su detalle (opcional)." },
        estado: {
          type: "string",
          enum: ["Borrador", "Enviada a proveedor", "Compra presencial", "Completada", "Cancelada"],
          description: "Filtrar por estado de la orden (opcional).",
        },
        desde: { type: "string", description: "Fecha inicial YYYY-MM-DD (opcional)." },
        hasta: { type: "string", description: "Fecha final YYYY-MM-DD (opcional)." },
        limite: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          description: "Cantidad máxima de órdenes a devolver (por defecto 20, máximo 50).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "crear_orden_compra",
    description:
      "Crea una nueva orden de compra en estado Borrador a partir de productos del catálogo de SmartFinance (ID y cantidad). Toma los precios reales del catálogo, calcula subtotales y total, rechaza si algún producto no existe o no tiene precio, y nunca registra gastos ni afecta cuentas o presupuesto. Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        productos: {
          type: "array",
          minItems: 1,
          maxItems: 50,
          description: "Lista de productos del catálogo con su ID y cantidad.",
          items: {
            type: "object",
            properties: {
              productoId: { type: "string", description: "ID del producto en el catálogo (obtenido con consultar_catalogo_productos)." },
              cantidad: { type: "number", exclusiveMinimum: 0, description: "Cantidad a pedir (mayor que 0)." },
            },
            required: ["productoId", "cantidad"],
            additionalProperties: false,
          },
        },
        proveedorNombre: { type: "string", description: "Nombre opcional del proveedor o supermercado." },
        notas: { type: "string", description: "Notas opcionales para la orden." },
        categoriaGasto: { type: "string", description: "Categoría de gasto sugerida (opcional)." },
        fechaPlaneada: { type: "string", description: "Fecha planeada de compra YYYY-MM-DD (opcional)." },
      },
      required: ["productos"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "editar_orden_compra",
    description:
      "Edita una orden de compra existente en estado 'Borrador' o 'Compra presencial' (por ID de documento o folio como OC00015). Permite agregar productos del catálogo (si ya está en la orden suma la cantidad conservando su precio original), cambiar cantidades (>0), quitar productos y/o actualizar proveedorNombre, fechaPlaneada, categoriaGasto y notas en una sola transacción atómica. Rechaza órdenes en otros estados, órdenes que ya tienen un gasto o movimiento registrado, productos faltantes/sin precio en el catálogo o dejar la orden vacía. Nunca cambia folio, fecha de creación, estado ni modalidad, ni registra gastos ni afecta cuentas, presupuesto o existencias. Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "ID del documento o folio de la orden de compra a editar, por ejemplo 'OC00015' (obligatorio).",
        },
        agregar: {
          type: "array",
          maxItems: 50,
          description:
            "Lista opcional de productos del catálogo a agregar. Si el producto ya existe en la orden, suma la cantidad a la línea existente sin duplicarla y conserva el precio que ya tenía.",
          items: {
            type: "object",
            properties: {
              productoId: { type: "string", description: "ID del producto en el catálogo." },
              cantidad: { type: "number", exclusiveMinimum: 0, description: "Cantidad a agregar (mayor que 0)." },
            },
            required: ["productoId", "cantidad"],
            additionalProperties: false,
          },
        },
        cambiarCantidad: {
          type: "array",
          maxItems: 50,
          description: "Lista opcional de productos que ya están en la orden para actualizar su cantidad (debe ser mayor que 0).",
          items: {
            type: "object",
            properties: {
              productoId: { type: "string", description: "ID del producto existente en la orden." },
              cantidad: { type: "number", exclusiveMinimum: 0, description: "Nueva cantidad (mayor que 0)." },
            },
            required: ["productoId", "cantidad"],
            additionalProperties: false,
          },
        },
        quitar: {
          type: "array",
          maxItems: 50,
          description: "Lista opcional de productoId a eliminar de la orden (la orden no puede quedar vacía).",
          items: { type: "string" },
        },
        proveedorNombre: { type: "string", description: "Nombre nuevo del proveedor o supermercado (opcional)." },
        fechaPlaneada: { type: "string", description: "Fecha planeada de compra en formato YYYY-MM-DD (opcional)." },
        categoriaGasto: { type: "string", description: "Categoría de gasto sugerida para la orden (opcional)." },
        notas: { type: "string", description: "Notas actualizadas de la orden (opcional)." },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "registrar_producto_catalogo",
    description:
      "Registra un nuevo producto en el catálogo de SmartFinance con nombre, precio en RD$ (>0) y categoría válida del catálogo. Detecta duplicados exactos (nombre+proveedor o código de barras) y productos parecidos (requiere permitirSimilar: true para guardar uno parecido). Enlaza el proveedor con una entidad existente sin crear nuevas. Descarga y guarda una copia propia de la imagen desde imagenUrl (JPG/PNG/WebP https) o la extrae desde urlReferencia (JSON-LD Product u og:image). Desactiva seguimiento de inventario y pedido automático. Nunca crea órdenes ni gastos. Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        nombre: { type: "string", description: "Nombre del producto (obligatorio)." },
        precio: { type: "number", exclusiveMinimum: 0, description: "Precio en pesos dominicanos (RD$), mayor que 0 (obligatorio)." },
        categoria: {
          type: "string",
          description: "Categoría existente del catálogo (ej. Alimentos, Carnes y Embutidos, Higiene personal, Limpieza, Bebidas, Otros).",
        },
        unidad: { type: "string", description: "Unidad de medida (por defecto 'unidad')." },
        proveedorNombre: { type: "string", description: "Nombre del proveedor o supermercado (opcional; se enlaza si coincide con una entidad registrada)." },
        codigoBarras: { type: "string", description: "Código de barras del producto (opcional)." },
        urlReferencia: { type: "string", description: "Enlace https a la página del producto (ej. supermercadosrd.com) para referencia y extracción de foto si no se envía imagenUrl (opcional)." },
        imagenUrl: { type: "string", description: "Enlace https directo a una imagen JPG, PNG o WebP del producto (opcional)." },
        permitirSimilar: {
          type: "boolean",
          description: "Si es false (por defecto) y existen productos parecidos, devuelve los parecidos sin guardar. Envía true para guardar aun si hay productos parecidos.",
        },
      },
      required: ["nombre", "precio", "categoria"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "editar_producto_catalogo",
    description:
      "Edita únicamente los campos enviados de un producto existente del catálogo por su ID (nombre, precio, categoria, unidad, proveedorNombre, codigoBarras, urlReferencia y/o imagenUrl). Aplica las mismas validaciones de precio, categoría y duplicados que registrar_producto_catalogo. Nunca modifica existencia, seguimiento de inventario ni pedido automático, ni altera órdenes ya creadas. Si el producto ya tiene imagen, urlReferencia no la reemplaza (solo imagenUrl). Si la nueva imagen falla, conserva la imagen anterior y avisa. Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID exacto del producto en el catálogo (obligatorio)." },
        nombre: { type: "string", description: "Nombre nuevo del producto (opcional)." },
        precio: { type: "number", exclusiveMinimum: 0, description: "Precio nuevo en RD$, mayor que 0 (opcional; solo aplica a órdenes futuras)." },
        categoria: { type: "string", description: "Categoría válida del catálogo (opcional)." },
        unidad: { type: "string", description: "Unidad nueva (opcional)." },
        proveedorNombre: { type: "string", description: "Proveedor nuevo (opcional; se enlaza si coincide con una entidad existente)." },
        codigoBarras: { type: "string", description: "Código de barras nuevo (opcional; envía cadena vacía para limpiarlo)." },
        urlReferencia: { type: "string", description: "Enlace https de referencia nuevo (opcional; solo extrae imagen si el producto aún no tiene imagen)." },
        imagenUrl: { type: "string", description: "Enlace https directo a una imagen JPG, PNG o WebP para poner o reemplazar la imagen (opcional)." },
        permitirSimilar: {
          type: "boolean",
          description: "Si es true, permite guardar aunque el nombre nuevo se parezca a otro producto existente (por defecto false).",
        },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "cambiar_estado_producto_catalogo",
    description:
      "Activa o desactiva un producto del catálogo sin borrarlo (activo: true o false). Los productos inactivos no aparecen en consultar_catalogo_productos (salvo incluirInactivos: true) ni pueden usarse en órdenes nuevas, mientras las órdenes y movimientos anteriores quedan intactos. Rechaza desactivar si el producto tiene pedido automático activado. Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID exacto del producto en el catálogo (obligatorio)." },
        activo: { type: "boolean", description: "true para activar/reactivar el producto, false para desactivarlo (obligatorio)." },
      },
      required: ["id", "activo"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "consultar_prestamos",
    description:
      "Consulta el listado completo o el detalle de un préstamo (incluyendo microcréditos, marcados con esMicrocredito: true). Permite filtrar por entidad y por estado ('activo' o 'saldado'), o buscar uno específico por ID o código/nombre (ej. PT01). Devuelve entidad, monto original, fecha de inicio, fecha del primer pago, saldo pendiente, fecha y origen del saldo (usuario, sincronizado, estimado o sin registrar), tasa y período (mensual/anual), tipo deducido (cuotas o pago_unico), cuota, frecuencia, días de pago, cantidad de cuotas, cuotas pagadas/restantes, próxima fecha de pago, últimos pagos y lista de datos faltantes. Incluye saldoPendienteTotal y totalMensualEnCuotas (quincenal cuenta 2x/mes; pago único se reporta aparte) indicando qué préstamos quedaron fuera por falta de datos.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Opcional. ID del documento o código/nombre del préstamo (ej. PT01) para consultar el detalle de un préstamo específico.",
        },
        entidad: {
          type: "string",
          description: "Opcional. Filtra préstamos por entidad financiera (coincidencia parcial sin acentos ni mayúsculas).",
        },
        estado: {
          type: "string",
          enum: ["activo", "saldado", "todos"],
          description: "Opcional. Filtra por estado: 'activo', 'saldado' o 'todos' (por defecto 'todos').",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "editar_prestamo",
    description:
      "Edita únicamente los datos enviados de un préstamo existente (por ID o código ej. PT01), dejando intactos los demás campos. Permite actualizar entidad, montoOriginal, fechaInicio, fechaPrimerPago, saldoPendiente, fechaSaldo, tasaInteres+tasaPeriodo, frecuenciaCuota ('Mensual', 'Quincenal', 'Personalizado' o 'Fecha límite'), cuota, diasPago, cantidadCuotas, fechaLimite y montoAPagar. Al actualizar saldoPendiente guarda saldoOrigen 'usuario', fechaSaldo y pagadoAlSync para que pagos posteriores bajen el saldo sin duplicar pagos previos. Nunca crea, elimina ni marca préstamos como saldados, ni toca movimientos, cuentas, presupuestos ni checklist. Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID del documento o código del préstamo (ej. PT01) (obligatorio)." },
        entidad: { type: "string", description: "Nombre de la entidad o prestamista (opcional)." },
        montoOriginal: { type: "number", exclusiveMinimum: 0, description: "Monto original aprobado (> 0) (opcional)." },
        fechaInicio: { type: "string", description: "Fecha de inicio en formato YYYY-MM-DD (opcional)." },
        fechaPrimerPago: {
          type: "string",
          description:
            "Fecha de la primera cuota (YYYY-MM-DD) en préstamos Mensual o Quincenal. Con ella no se generan cuotas antes de esa fecha ni más que cantidadCuotas contando desde la primera. Envía una cadena vacía para quitarla y volver al cálculo por fechaInicio (opcional).",
        },
        saldoPendiente: {
          type: "number",
          minimum: 0,
          description: "Saldo pendiente actual (>= 0). Al actualizarlo se guarda saldoOrigen 'usuario', fechaSaldo y pagadoAlSync (opcional).",
        },
        fechaSaldo: { type: "string", description: "Fecha del saldo pendiente en formato YYYY-MM-DD (por defecto hoy RD al actualizar saldoPendiente) (opcional)." },
        tasaInteres: {
          type: "number",
          minimum: 0,
          description: "Tasa de interés (>= 0). Si se envía, debe venir acompañada de tasaPeriodo ('mensual' o 'anual') (opcional).",
        },
        tasaPeriodo: {
          type: "string",
          enum: ["mensual", "anual"],
          description: "Período de la tasa de interés: 'mensual' o 'anual' (obligatorio si se envía tasaInteres).",
        },
        frecuenciaCuota: {
          type: "string",
          enum: ["Mensual", "Quincenal", "Personalizado", "Fecha límite"],
          description: "Frecuencia de pago: 'Mensual', 'Quincenal', 'Personalizado' o 'Fecha límite' (pago único) (opcional).",
        },
        cuota: {
          type: "number",
          exclusiveMinimum: 0,
          description: "Monto de cada cuota (> 0). En frecuencia Quincenal es el monto por quincena (opcional).",
        },
        diasPago: {
          type: "array",
          items: { type: "integer", minimum: 1, maximum: 31 },
          minItems: 1,
          maxItems: 2,
          description: "Días de pago del mes (1–31): 1 día para Mensual, 2 días distintos para Quincenal (ej. [15, 30]) (opcional).",
        },
        cantidadCuotas: {
          type: "integer",
          minimum: 1,
          description: "Cantidad total de cuotas del préstamo (entero >= 1) (opcional).",
        },
        fechaLimite: { type: "string", description: "Fecha límite de pago (YYYY-MM-DD) para préstamos de pago único ('Fecha límite') (opcional)." },
        montoAPagar: { type: "number", exclusiveMinimum: 0, description: "Monto total a pagar (> 0) para préstamos de pago único ('Fecha límite') (opcional)." },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "consultar_tareas",
    description:
      "Lista las tareas de 'Mis tareas' (calendario de SmartFinance) con su ID, título, fecha y estado. Por defecto solo las pendientes.",
    inputSchema: {
      type: "object",
      properties: {
        incluirCompletadas: { type: "boolean", description: "Si es true, incluye también las completadas y canceladas." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "eliminar_tarea",
    description:
      "Elimina definitivamente UNA tarea de 'Mis tareas'. ANTES de llamarla, dile al usuario el título y la fecha de la tarea y espera su autorización explícita para esa tarea; pedir la eliminación en general no basta. Obtén los datos con consultar_tareas. Solo elimina eventos de tipo Tarea, nunca pagos, movimientos ni otros eventos. Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID exacto de la tarea (de consultar_tareas)." },
        titulo: { type: "string", description: "Título exacto de la tarea; debe coincidir con el guardado." },
        fecha: { type: "string", description: "Fecha guardada de la tarea (YYYY-MM-DD); debe coincidir." },
        autorizadoPorUsuario: {
          type: "boolean",
          description: "true solo si el usuario autorizó eliminar esta tarea después de oír su título y fecha.",
        },
      },
      required: ["id", "titulo", "fecha", "autorizadoPorUsuario"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "mover_cuota_prestamo",
    description:
      "Mueve UNA sola cuota pendiente de un préstamo a otra fecha, igual que 'Mover a otra quincena' en el checklist, sin cambiar el día de pago del préstamo ni las cuotas de los demás meses. Indica el préstamo, la fechaActual de la cuota (fechaCuota en consultar_presupuesto_y_checklist) y la nuevaFecha. Para deshacerlo, vuelve a moverla a su fecha anterior. No registra pagos, no toca movimientos ni cuentas y no avisa a la entidad. Rechaza cuotas pagadas, con abono parcial o divididas en quincenas, y préstamos de pago único (usa editar_prestamo con fechaLimite). Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID del documento o código del préstamo (ej. PT01) (obligatorio)." },
        fechaActual: {
          type: "string",
          description: "Fecha que tiene hoy la cuota a mover, en formato YYYY-MM-DD (obligatorio).",
        },
        nuevaFecha: {
          type: "string",
          description: "Nueva fecha de la cuota, de hoy en adelante, en formato YYYY-MM-DD (obligatorio).",
        },
      },
      required: ["id", "fechaActual", "nuevaFecha"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "editar_tarjeta_credito",
    description:
      "Edita únicamente los datos enviados de una tarjeta de crédito existente (por ID, ver consultar_tarjetas_credito), dejando intactos los demás. Límite, balances y pago mínimo requieren 'moneda' (RD o USD) y cada moneda se guarda por separado, sin convertir. Al registrar balanceALaFecha guarda quién lo puso y su fecha; los consumos y pagos posteriores lo ajustan solos. Si un balance pasa del límite lo guarda y lo avisa. No crea movimientos, no registra pagos ni marca el checklist. Nunca envíes el número completo de la tarjeta, el código de seguridad ni la fecha de expiración: se rechazan. Devuelve los valores anteriores y los nuevos. Requiere permiso de escritura MCP.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID de la tarjeta (obligatorio)." },
        moneda: {
          type: "string",
          enum: ["RD", "USD"],
          description: "Moneda de los montos enviados. Obligatoria con límite, balances, pago mínimo o sus fechas.",
        },
        limiteAprobado: { type: "number", minimum: 0, description: "Límite aprobado en la moneda indicada (opcional)." },
        balanceALaFecha: { type: "number", minimum: 0, description: "Balance adeudado a la fecha en la moneda indicada (opcional)." },
        fechaBalance: { type: "string", description: "Fecha del balance a la fecha, YYYY-MM-DD, no futura (por defecto hoy en RD)." },
        balanceAlCorte: {
          type: "number",
          minimum: 0,
          description: "Balance al corte en la moneda indicada: lo que hay que pagar para no generar intereses (opcional).",
        },
        fechaBalanceCorte: {
          type: "string",
          description: "Fecha del corte al que corresponde balanceAlCorte, YYYY-MM-DD (por defecto, el último corte según el día de corte).",
        },
        vencimientoBalanceCorte: {
          type: "string",
          description: "Fecha límite de pago de ese corte, YYYY-MM-DD. Si no se envía se calcula; cadena vacía para volver al cálculo.",
        },
        pagoMinimo: { type: "number", minimum: 0, description: "Pago mínimo en la moneda indicada; 0 es válido (opcional)." },
        diaCorte: { type: "integer", minimum: 1, maximum: 31, description: "Día del mes en que corta (opcional)." },
        diaPago: { type: "integer", minimum: 1, maximum: 31, description: "Día del mes en que vence el pago (opcional)." },
        proximaFechaCorte: { type: "string", description: "Próxima fecha de corte, YYYY-MM-DD; cadena vacía para calcularla (opcional)." },
        proximoVencimientoPago: {
          type: "string",
          description: "Próximo vencimiento de pago, YYYY-MM-DD; cadena vacía para calcularlo (opcional).",
        },
        tasaInteresAnual: { type: "number", minimum: 0, maximum: 1000, description: "Tasa de interés anual en % (opcional)." },
        ultimos4: { type: "string", pattern: "^[0-9]{4}$", description: "Solo los últimos 4 dígitos (opcional)." },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "auditar_prestamos",
    description:
      "Auditoría de solo lectura de préstamos y cuotas del checklist. No modifica ningún dato. Devuelve: préstamos marcados como Pagado sin cobertura real de pagos, préstamos cerrados sin pago registrado, cuotas marcadas como pagadas sin movimiento enlazado, pagos de préstamo sin enlazar a una cuota, pagos enlazados a más de una cuota y diagnóstico de overrides/cuotas de préstamos activos.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

const WRITE_TOOL_NAMES = new Set(
  MCP_TOOLS.filter((t) => t.annotations?.readOnlyHint === false).map((t) => t.name)
);

const CATEGORIAS_BASE_SMARTFINANCE = [
  "Vivienda",
  "Servicios",
  "Seguro de vehículo",
  "Otro fijo",
  "Alimentación",
  "Transporte",
  "Combustible",
  "Estacionamiento",
  "Ropa",
  "Entretenimiento",
  "Salud",
  "Compras",
  "Otro variable",
  "Pago de tarjeta",
  "Pago de préstamo",
  "Pago de servicio",
  "Ahorro",
  "Diezmo",
  "Salario",
  "Ingreso extra",
  "Bonificación",
  "Reembolso",
  "Otros ingresos",
];

const CAMPOS_PROHIBIDOS_EDITAR_MOV = new Set([
  "monto",
  "amount",
  "fecha",
  "date",
  "cuenta",
  "cuentaid",
  "cuentanombre",
  "cuentaorigen",
  "cuentaorigenid",
  "cuentaorigennombre",
  "cuentadestino",
  "cuentadestinoid",
  "tarjeta",
  "tarjetaid",
  "metodopago",
  "tipo",
  "type",
]);

const CAMPOS_PROHIBIDOS_EDITAR_OC = new Set([
  "folio",
  "fecha",
  "estado",
  "modalidad",
  "movimientoid",
  "movimientoids",
  "gastoid",
  "historialids",
  "fechacompletada",
  "createdat",
  "origen",
]);

const ESTADOS_EDITABLES_OC = new Set(["borrador", "compra presencial"]);

const CATEGORIAS_CATALOGO_BASE = [
  "Alimentos",
  "Bebidas",
  "Carnes y Embutidos",
  "Higiene personal",
  "Limpieza",
  "Otros",
];

const CAMPOS_PROHIBIDOS_EDITAR_PROD = new Set([
  "seguimiento",
  "seguimientoinventario",
  "existencia",
  "existenciaactual",
  "unidadesdisponibles",
  "unidadesporpaquete",
  "consumodiario",
  "fechainicio",
  "diasaviso",
  "pedidoautomatico",
  "cantidadpedidoauto",
  "activo",
]);

const STOPWORDS_PRODUCTO = new Set([
  "de",
  "del",
  "la",
  "las",
  "el",
  "los",
  "y",
  "e",
  "con",
  "sin",
  "en",
  "para",
  "por",
  "al",
  "a",
  "un",
  "una",
  "unos",
  "unas",
]);

function escapeRegExp(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizarNombreProducto(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizarCodigoBarras(str) {
  return String(str || "")
    .replace(/[\s-]+/g, "")
    .trim()
    .toLowerCase();
}

function distanciaLevenshtein(a, b) {
  if (a === b) return 0;
  if (!a) return b.length;
  if (!b) return a.length;
  if (Math.abs(a.length - b.length) > 3) return 99;
  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function sonNombresParecidos(normA, normB) {
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const minLen = Math.min(normA.length, normB.length);
  if (minLen >= 5 && (normA.includes(normB) || normB.includes(normA))) {
    return true;
  }
  if (minLen >= 5 && distanciaLevenshtein(normA, normB) <= 2) {
    return true;
  }
  const tokensA = Array.from(
    new Set(normA.split(" ").filter((t) => t.length >= 2 && !STOPWORDS_PRODUCTO.has(t)))
  );
  const tokensB = Array.from(
    new Set(normB.split(" ").filter((t) => t.length >= 2 && !STOPWORDS_PRODUCTO.has(t)))
  );
  if (tokensA.length === 0 || tokensB.length === 0) return false;
  const setB = new Set(tokensB);
  const compartidos = tokensA.filter((t) => setB.has(t)).length;
  const minTokens = Math.min(tokensA.length, tokensB.length);
  if (compartidos >= 2 && compartidos / minTokens >= 0.5) {
    return true;
  }
  return false;
}

function validarUrlHttpsBasica(rawUrl, campo) {
  const clean = String(rawUrl || "").trim();
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    throw new Error(`El campo '${campo}' debe ser un enlace válido con formato https://...`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`El campo '${campo}' debe usar protocolo seguro https://.`);
  }
  return parsed.href;
}

function resolverCategoriaCatalogo(rawCategoria, productosExistentes) {
  const catLimpia = sanitizeText(rawCategoria, 80);
  const mapaValidas = new Map();
  for (const base of CATEGORIAS_CATALOGO_BASE) {
    mapaValidas.set(normalizarTexto(base), base);
  }
  for (const p of productosExistentes || []) {
    const c = String(p?.category || "").trim();
    if (c) mapaValidas.set(normalizarTexto(c), c);
  }
  const disponibles = Array.from(new Set(mapaValidas.values())).sort((a, b) => a.localeCompare(b, "es"));
  if (!catLimpia) {
    throw new McpStructuredError(
      `Debes indicar una categoría válida del catálogo. Disponibles: ${disponibles.join(", ")}.`,
      { codigo: "categoria_invalida", categoriasDisponibles: disponibles }
    );
  }
  const resuelta = mapaValidas.get(normalizarTexto(catLimpia));
  if (!resuelta) {
    throw new McpStructuredError(
      `La categoría "${catLimpia}" no existe en el catálogo. Categorías disponibles: ${disponibles.join(", ")}.`,
      { codigo: "categoria_invalida", categoriaRecibida: catLimpia, categoriasDisponibles: disponibles }
    );
  }
  return { categoria: resuelta, categoriasDisponibles: disponibles };
}

function resolverProveedorEntidad(proveedorNombreRaw, entidades) {
  const limpio = sanitizeText(proveedorNombreRaw || "", 120);
  if (!limpio) {
    return { entidadId: null, entidadName: "", tienda: null, avisoProveedor: null };
  }
  const qNorm = normalizarNombreProducto(limpio);
  const sinPrefijo = (s) =>
    normalizarNombreProducto(s).replace(/^(supermercados?|hipermercados?|mercados?|farmacias?|tiendas?)\s+/, "").trim();
  const qCore = sinPrefijo(limpio);

  const lista = Array.isArray(entidades) ? entidades : [];
  let match =
    lista.find((e) => e?.name && normalizarNombreProducto(e.name) === qNorm) || null;
  if (!match && qCore.length >= 3) {
    const coreMatches = lista.filter((e) => e?.name && sinPrefijo(e.name) === qCore);
    if (coreMatches.length === 1) {
      match = coreMatches[0];
    }
  }

  if (match) {
    return {
      entidadId: match.id || match.docId,
      entidadName: match.name || limpio,
      tienda: match.name || limpio,
      avisoProveedor: null,
    };
  }

  return {
    entidadId: null,
    entidadName: "",
    tienda: limpio,
    avisoProveedor: `El proveedor "${limpio}" no coincide con ninguna entidad registrada en SmartFinance; se guardó solo el nombre sin crear una entidad nueva.`,
  };
}

function formatearProductoCatalogo(p, hoyStr) {
  const precioNum = p.price != null && Number.isFinite(Number(p.price)) ? Number(p.price) : null;
  const rawImageUrl = typeof p.imageUrl === "string" ? p.imageUrl.trim() : "";
  const esDataUrl = /^data:/i.test(rawImageUrl);
  const tieneImagen = Boolean(rawImageUrl);
  const imagenUrlPublica = rawImageUrl && !esDataUrl ? rawImageUrl : null;
  return {
    id: p.id,
    activo: p.activo !== false,
    nombre: p.name || "",
    categoria: p.category || null,
    precio: precioNum,
    precioFormateado: precioNum != null && precioNum > 0 ? fmtRD(precioNum) : "Sin precio registrado",
    unidad: p.unit || "unidad",
    proveedor: p.entidadName || p.tienda || null,
    tienda: p.tienda || null,
    entidadId: p.entidadId || null,
    codigoBarras: p.codigoBarras || null,
    urlReferencia: p.urlReferencia || null,
    tieneImagen,
    imagenUrl: imagenUrlPublica,
    proteinaPor100g: p.proteinaPor100g != null ? Number(p.proteinaPor100g) : null,
    seguimientoInventario: Boolean(p.seguimiento),
    existenciaActual: calcularExistenciaActualProducto(p, hoyStr),
    unidadesPorPaquete: p.unidadesPorPaquete != null ? Number(p.unidadesPorPaquete) : null,
    consumoDiario: p.consumoDiario != null ? Number(p.consumoDiario) : null,
    diasAviso: p.diasAviso != null ? Number(p.diasAviso) : null,
    pedidoAutomatico: Boolean(p.pedidoAutomatico),
  };
}

function buscarDuplicadosYSimilaresCatalogo({
  nombre,
  proveedorNombre,
  entidadId,
  codigoBarras,
  productos,
  excludeId = null,
}) {
  const normNombre = normalizarNombreProducto(nombre);
  const normProv = normalizarNombreProducto(proveedorNombre || "");
  const normBarcode = normalizarCodigoBarras(codigoBarras || "");

  const similares = [];
  for (const p of productos || []) {
    if (!p || (excludeId && p.id === excludeId)) continue;

    // 1. Duplicado exacto por código de barras
    if (normBarcode && p.codigoBarras && normalizarCodigoBarras(p.codigoBarras) === normBarcode) {
      return { tipo: "exacto", motivo: "codigo_barras", existente: p, similares: [] };
    }

    const pNormNombre = normalizarNombreProducto(p.name || "");
    const pProvNombre = p.entidadName || p.tienda || "";
    const pNormProv = normalizarNombreProducto(pProvNombre);
    const mismoProveedor =
      (entidadId && p.entidadId && entidadId === p.entidadId) || normProv === pNormProv;

    // 2. Duplicado exacto por nombre normalizado + mismo proveedor
    if (normNombre && pNormNombre === normNombre && mismoProveedor) {
      return { tipo: "exacto", motivo: "nombre_y_proveedor", existente: p, similares: [] };
    }

    // 3. Producto parecido (nombre similar o mismo nombre con distinto proveedor)
    if (sonNombresParecidos(normNombre, pNormNombre)) {
      similares.push(p);
    }
  }

  return { tipo: similares.length > 0 ? "similar" : "ninguno", existente: null, similares: similares.slice(0, 10) };
}

function calcularExistenciaActualProducto(p, hoyStr) {
  if (!p?.seguimiento) return null;
  const base =
    p.unidadesDisponibles != null
      ? Number(p.unidadesDisponibles)
      : p.unidadesPorPaquete != null
        ? Number(p.unidadesPorPaquete)
        : null;
  if (!Number.isFinite(base)) return null;
  const consumo = Number(p.consumoDiario) || 0;
  if (consumo <= 0 || !isValidYmd(p.fechaInicio)) {
    return Math.max(0, Math.round(base * 100) / 100);
  }
  const inicio = new Date(`${p.fechaInicio}T00:00:00Z`);
  const hoyDate = new Date(`${hoyStr}T00:00:00Z`);
  const dias = Math.max(0, Math.floor((hoyDate - inicio) / 86400000));
  return Math.max(0, Math.round((base - dias * consumo) * 100) / 100);
}

// ---- Helpers puros de préstamos (compartidos por consultar_prestamos, editar_prestamo y obligaciones) ----
const FRECUENCIAS_PRESTAMO_VALIDAS = ["Mensual", "Quincenal", "Personalizado", "Fecha límite"];

function round2Mcp(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function ajustarDiaAlMesMcp(anio, mes1a12, dia) {
  const dNum = parseInt(dia, 10);
  if (!Number.isFinite(dNum) || dNum < 1 || dNum > 31) return null;
  const ultimoDia = new Date(anio, mes1a12, 0).getDate();
  const diaReal = Math.min(dNum, ultimoDia);
  const mm = String(mes1a12).padStart(2, "0");
  const dd = String(diaReal).padStart(2, "0");
  return `${anio}-${mm}-${dd}`;
}

function diffDiasYmdMcp(desdeYmd, hastaYmd) {
  if (!isValidYmd(desdeYmd) || !isValidYmd(hastaYmd)) return null;
  const [y1, m1, d1] = desdeYmd.split("-").map(Number);
  const [y2, m2, d2] = hastaYmd.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

function deducirTipoPrestamoMcp(p) {
  if (p?.frecuenciaCuota === "Fecha límite" || Boolean(p?.esMicrocredito)) {
    return "pago_unico";
  }
  return "cuotas";
}

function esMovimientoPagoPrestamoMcp(m) {
  if (!m) return false;
  if (m.category === "Desembolso de préstamo" || m.type === "Desembolso de préstamo") return false;
  const esPago = m.category === "Pago de préstamo" || m.type === "Pago de préstamo";
  if (!esPago) return false;
  return (Number(m.amount ?? m.monto) || 0) > 0;
}

function movimientoPerteneceAPrestamoMcp(m, p) {
  if (!esMovimientoPagoPrestamoMcp(m) || !p) return false;
  if (m.prestamoId && p.id && String(m.prestamoId) === String(p.id)) return true;
  if (m.prestamoNumero && p.numero && String(m.prestamoNumero) === String(p.numero)) return true;
  return false;
}

function obtenerPagosDePrestamoMcp(p, movimientos) {
  const list = (movimientos || []).filter((m) => movimientoPerteneceAPrestamoMcp(m, p));
  list.sort((a, b) => String(b.date || b.fecha || "").localeCompare(String(a.date || a.fecha || "")));
  const totalPagado = round2Mcp(list.reduce((s, m) => s + (Number(m.amount ?? m.monto) || 0), 0));
  return { pagos: list, totalPagado };
}

function obtenerFechaSaldadoRealMcp(p, movimientos) {
  if (!p || p.cerradoSinPago === true) return null;
  const { pagos } = obtenerPagosDePrestamoMcp(p, movimientos);
  if (pagos.length === 0) return null;
  let ultima = null;
  for (const m of pagos) {
    const f = String(m.date || m.fecha || "").slice(0, 10);
    if (f && (!ultima || f > ultima)) ultima = f;
  }
  return ultima;
}

function esNumeroValidoSaldoMcp(val) {
  if (val === null || val === undefined) return false;
  if (typeof val === "string" && val.trim() === "") return false;
  const n = Number(val);
  return Number.isFinite(n);
}

function evaluarCoberturaPagosPrestamoMcp(p, movimientos = []) {
  const { pagos, totalPagado } = obtenerPagosDePrestamoMcp(p, movimientos);
  const ultimoPagoFecha = obtenerFechaSaldadoRealMcp(p, movimientos);
  const cantidadPagos = pagos.length;

  if (!p) {
    return {
      cubierto: false,
      totalAdeudado: null,
      totalPagado,
      faltante: null,
      faltanDatos: true,
      fuente: "sin_datos",
      ultimoPagoFecha,
      cantidadPagos,
      mensajeFaltante: "No se encontró el préstamo.",
    };
  }

  let totalAdeudado = null;
  let fuente = "sin_datos";

  const tipo = deducirTipoPrestamoMcp(p);
  if (tipo === "pago_unico" && esNumeroValidoSaldoMcp(p.montoAPagar) && Number(p.montoAPagar) > 0) {
    totalAdeudado = round2Mcp(Number(p.montoAPagar));
    fuente = "montoAPagar";
  } else if (
    p.frecuenciaCuota === "Personalizado" &&
    Array.isArray(p.cuotasPersonalizadas) &&
    p.cuotasPersonalizadas.length > 0 &&
    p.cuotasPersonalizadas.every((c) => c && esNumeroValidoSaldoMcp(c.monto) && Number(c.monto) > 0)
  ) {
    totalAdeudado = round2Mcp(p.cuotasPersonalizadas.reduce((s, c) => s + Number(c.monto), 0));
    fuente = "cuotasPersonalizadas";
  } else {
    const cuotaNum = esNumeroValidoSaldoMcp(p.cuota) && Number(p.cuota) > 0 ? Number(p.cuota) : null;
    const totalCuotas = obtenerTotalCuotasPrestamoMcp(p);
    if (cuotaNum && totalCuotas && totalCuotas > 0 && tipo === "cuotas") {
      totalAdeudado = round2Mcp(cuotaNum * totalCuotas);
      fuente = "cuota_por_cantidad";
    } else if (esNumeroValidoSaldoMcp(p.saldoActual) && Number(p.saldoActual) > 0) {
      const saldoBase = Number(p.saldoActual);
      const pagadoBase = esNumeroValidoSaldoMcp(p.pagadoAlSync) ? Math.max(0, Number(p.pagadoAlSync)) : 0;
      totalAdeudado = round2Mcp(saldoBase + pagadoBase);
      fuente = "saldoActual";
    } else if (esNumeroValidoSaldoMcp(p.montoAprobado) && Number(p.montoAprobado) > 0) {
      totalAdeudado = round2Mcp(Number(p.montoAprobado));
      fuente = "montoAprobado";
    }
  }

  if (totalAdeudado == null || !(totalAdeudado > 0)) {
    return {
      cubierto: false,
      totalAdeudado: null,
      totalPagado,
      faltante: null,
      faltanDatos: true,
      fuente: "sin_datos",
      ultimoPagoFecha,
      cantidadPagos,
      mensajeFaltante:
        "Faltan datos para saber cuánto se debía en este préstamo (registra monto a pagar, cuota y cantidad de cuotas, o saldo pendiente).",
    };
  }

  const faltante = round2Mcp(Math.max(totalAdeudado - totalPagado, 0));
  const cubierto = cantidadPagos > 0 && totalPagado >= totalAdeudado - 0.01;

  let mensajeFaltante = "";
  if (!cubierto) {
    if (cantidadPagos === 0) {
      mensajeFaltante = `Este préstamo no tiene ningún pago registrado. Faltan RD$${faltante.toFixed(2)} para cubrir lo adeudado (RD$${totalAdeudado.toFixed(2)}).`;
    } else {
      mensajeFaltante = `Los pagos registrados (RD$${totalPagado.toFixed(2)}) no cubren lo adeudado (RD$${totalAdeudado.toFixed(2)}). Faltan RD$${faltante.toFixed(2)}.`;
    }
  }

  return {
    cubierto,
    totalAdeudado,
    totalPagado,
    faltante,
    faltanDatos: false,
    fuente,
    ultimoPagoFecha,
    cantidadPagos,
    mensajeFaltante,
  };
}

function evaluarSaldoPrestamoMcp(p, totalPagado) {
  const pg = round2Mcp(Number(totalPagado) || 0);
  if (p?.estado === "Pagado") {
    return {
      saldo: 0,
      origen: "saldado",
      estimado: false,
      explicacion: "El préstamo figura como saldado.",
    };
  }

  const tieneSaldoActual = esNumeroValidoSaldoMcp(p?.saldoActual);
  const tienePagadoAlSync = esNumeroValidoSaldoMcp(p?.pagadoAlSync);

  if (tieneSaldoActual && tienePagadoAlSync) {
    const base = Number(p.saldoActual);
    const origenBase =
      p.saldoOrigen === "usuario"
        ? "usuario"
        : p.saldoOrigen === "sincronizado"
          ? "sincronizado"
          : "sincronizado";
    const pagosDespues = round2Mcp(Math.max(0, pg - Number(p.pagadoAlSync)));
    const saldo = round2Mcp(Math.max(0, base - pagosDespues));
    if (pagosDespues > 0.005) {
      return {
        saldo,
        origen: "estimado",
        estimado: true,
        explicacion:
          origenBase === "usuario"
            ? "Estimado restando los pagos completos registrados después de la fecha del saldo (sin separar capital de intereses)."
            : "Estimado restando los pagos completos posteriores a la sincronización (sin separar capital de intereses).",
      };
    }
    return {
      saldo,
      origen: origenBase,
      estimado: false,
      explicacion:
        origenBase === "usuario"
          ? "Saldo registrado directamente por el usuario sin pagos posteriores registrados."
          : "Saldo sincronizado desde la entidad sin pagos posteriores registrados.",
    };
  }

  if (!p?.esRevolvente && tieneSaldoActual) {
    const base = round2Mcp(Math.max(0, Number(p.saldoActual)));
    const origenBase = p.saldoOrigen === "usuario" ? "usuario" : "registrado";
    return {
      saldo: base,
      origen: origenBase,
      estimado: false,
      explicacion:
        origenBase === "usuario"
          ? "Saldo registrado directamente por el usuario."
          : "Saldo registrado en el préstamo.",
    };
  }

  if (p?.frecuenciaCuota === "Fecha límite" && p?.montoAPagar != null && Number(p.montoAPagar) > 0) {
    const saldo = round2Mcp(Math.max(0, Number(p.montoAPagar) - pg));
    return {
      saldo,
      origen: pg > 0 ? "estimado" : "calculado",
      estimado: pg > 0,
      explicacion:
        pg > 0
          ? "Estimado como monto a pagar menos el total de pagos registrados (sin separar capital de intereses)."
          : "Tomado del monto a pagar registrado para préstamo de pago único.",
    };
  }

  if (p?.montoAprobado != null && Number(p.montoAprobado) > 0) {
    return {
      saldo: round2Mcp(Math.max(0, Number(p.montoAprobado) - pg)),
      origen: "estimado",
      estimado: true,
      explicacion: "Estimado como monto original menos el total de pagos registrados (no separa capital de intereses).",
    };
  }

  return {
    saldo: null,
    origen: SIN_REGISTRAR,
    estimado: false,
    explicacion: "Sin saldo registrado ni monto original suficiente para calcularlo.",
  };
}

// ---- Motor unificado de programación de cuotas de préstamos (espejo 1:1 de src/lib/prestamoDivision.js) ----
function normalizarDiasCobroMcp(diasCobroConfig) {
  let raw = null;
  if (Array.isArray(diasCobroConfig)) raw = diasCobroConfig;
  else if (Array.isArray(diasCobroConfig?.dias)) raw = diasCobroConfig.dias;
  else if (diasCobroConfig && (diasCobroConfig.dia1 != null || diasCobroConfig.dia2 != null)) {
    raw = [diasCobroConfig.dia1, diasCobroConfig.dia2].filter((x) => x != null);
  }
  const clean = (raw || [])
    .map((d) => parseInt(d, 10))
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 31);
  const uniq = [...new Set(clean)].sort((a, b) => a - b);
  return uniq.length >= 2 ? uniq : [15, 30];
}

function cortesDelMesMcp(diasCobro, year, month) {
  const max = new Date(Number(year), Number(month), 0).getDate();
  const norm = normalizarDiasCobroMcp(diasCobro);
  return [...new Set(norm.map((d) => Math.min(d, max)))].sort((a, b) => a - b);
}

function clasificarFechaMcp(fechaStr, diasCobroConfig) {
  if (!fechaStr || typeof fechaStr !== "string") return null;
  const parts = fechaStr.slice(0, 10).split("-").map(Number);
  if (parts.length < 3 || parts.some(isNaN)) return null;
  const [year, month, day] = parts;
  const cortes = cortesDelMesMcp(diasCobroConfig, year, month);
  if (day < cortes[0]) return { year, month, quincena: "Q1" };
  for (let i = 0; i < cortes.length - 1; i++) {
    if (day >= cortes[i] && day <= cortes[i + 1] - 1) {
      return { year, month, quincena: `Q${i + 2}` };
    }
  }
  let mesSiguiente = month + 1;
  let yearSiguiente = year;
  if (mesSiguiente > 12) {
    mesSiguiente = 1;
    yearSiguiente += 1;
  }
  return { year: yearSiguiente, month: mesSiguiente, quincena: "Q1" };
}

function esMicrocreditoPrestamoMcp(p) {
  if (!p) return false;
  if (p.tipoPrestamo === "Microcrédito") return true;
  if (p.frecuenciaCuota === "Fecha límite" && p.esMicrocredito) return true;
  return false;
}

function esCuotaDivididaEnMesMcp(prestamo, mes, anio) {
  if (!prestamo || !prestamo.dividirEnQuincenas) return false;
  if (prestamo.frecuenciaCuota && prestamo.frecuenciaCuota !== "Mensual") return false;
  const numMes = Number(mes);
  if (!numMes || numMes < 1 || numMes > 12) return false;
  if (anio != null) {
    const numAnio = Number(anio);
    const modoAnio = prestamo.modoAnioDivision || "todos";
    const anioObj = Number(prestamo.anioDivision) || 2027;
    if (modoAnio === "a_partir_de" && numAnio < anioObj) return false;
    if (modoAnio === "especifico" && numAnio !== anioObj) return false;
  }
  const escenario = prestamo.escenarioDivision || "anual";
  if (escenario === "anual") return true;
  if (escenario === "semestral") {
    const sem = numMes <= 6 ? 1 : 2;
    const lista = Array.isArray(prestamo.semestresDivision) && prestamo.semestresDivision.length
      ? prestamo.semestresDivision
      : [1];
    return lista.includes(sem);
  }
  if (escenario === "trimestral") {
    const tri = Math.ceil(numMes / 3);
    const lista = Array.isArray(prestamo.trimestresDivision) && prestamo.trimestresDivision.length
      ? prestamo.trimestresDivision
      : [1];
    return lista.includes(tri);
  }
  if (escenario === "personalizado") {
    return Array.isArray(prestamo.mesesDivision) && prestamo.mesesDivision.includes(numMes);
  }
  return true;
}

function ajustarDiaNumeroAlMesMcp(year, month, day) {
  const maxDia = new Date(Number(year), Number(month), 0).getDate();
  const d = Math.max(1, Math.min(Number(day) || 1, 31));
  return Math.min(d, maxDia);
}

function fechaYmdEnMesMcp(year, month, day) {
  const d = ajustarDiaNumeroAlMesMcp(year, month, day);
  return `${Number(year)}-${String(Number(month)).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function indicePeriodoQMcp(year, month, quincena) {
  return Number(year) * 24 + (Number(month) - 1) * 2 + (quincena === "Q2" ? 1 : 0);
}

function obtenerDiasPagoPrestamoMcp(prestamo) {
  if (!prestamo) return [];
  if (Array.isArray(prestamo.diasPago) && prestamo.diasPago.length > 0) {
    const clean = [
      ...new Set(
        prestamo.diasPago
          .map((d) => parseInt(d, 10))
          .filter((d) => Number.isInteger(d) && d >= 1 && d <= 31)
      ),
    ].sort((a, b) => a - b);
    if (clean.length > 0) return clean;
  }
  const legacyDia = parseInt(prestamo.diaPago, 10);
  if (Number.isInteger(legacyDia) && legacyDia >= 1 && legacyDia <= 31) {
    return [legacyDia];
  }
  return [];
}

const MESES_NOMBRE_MAP_MCP = {
  enero: 1, ene: 1,
  febrero: 2, feb: 2,
  marzo: 3, mar: 3,
  abril: 4, abr: 4,
  mayo: 5, may: 5,
  junio: 6, jun: 6,
  julio: 7, jul: 7,
  agosto: 8, ago: 8,
  septiembre: 9, setiembre: 9, sep: 9, sept: 9,
  octubre: 10, oct: 10,
  noviembre: 11, nov: 11,
  diciembre: 12, dic: 12,
};

function extraerMesCuotaCubiertaEnDescripcionMcp(descripcion) {
  if (!descripcion || typeof descripcion !== "string") return null;
  const norm = descripcion
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const rx = /(?:movid[ao]\s+de|adelant[ao]\s+de|correspond(?:e|iente)\s+a|cuota\s+de)\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|ene|feb|mar|abr|may|jun|jul|ago|sept|sep|oct|nov|dic)(?:\s+(?:de\s+)?(20\d{2}))?/i;
  const match = norm.match(rx);
  if (!match) return null;
  const month = MESES_NOMBRE_MAP_MCP[match[1]];
  if (!month) return null;
  const year = match[2] ? parseInt(match[2], 10) : null;
  return { month, year };
}

function fechaCoincideConDiaPagoPrestamoMcp(fechaMov, prestamo) {
  if (!fechaMov || !prestamo) return null;
  const parts = String(fechaMov).slice(0, 10).split("-").map(Number);
  if (parts.length < 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const [my, mm, md] = parts;

  if (prestamo.frecuenciaCuota === "Fecha límite" && typeof prestamo.fechaLimite === "string") {
    if (String(fechaMov).slice(0, 10) === prestamo.fechaLimite.slice(0, 10)) {
      return { year: my, month: mm, quincena: md <= 15 ? "Q1" : "Q2" };
    }
  }

  const dias = obtenerDiasPagoPrestamoMcp(prestamo);
  if (dias.length === 0) return null;

  for (const d of dias) {
    const diaAjustado = ajustarDiaNumeroAlMesMcp(my, mm, d);
    if (md === diaAjustado) {
      if (prestamo.frecuenciaCuota === "Quincenal") {
        const corteQ1 = dias.length >= 2 ? ajustarDiaNumeroAlMesMcp(my, mm, dias[0]) : 15;
        return { year: my, month: mm, quincena: md <= corteQ1 ? "Q1" : "Q2" };
      }
      return { year: my, month: mm, quincena: d <= 15 ? "Q1" : "Q2" };
    }
  }
  return null;
}

function movimientoPerteneceAPeriodoPrestamoMcp(mov, year, month, quincena, diasCobro = [15, 30], prestamo = null) {
  if (!mov) return false;
  const targetKey = `${Number(year)}-${Number(month)}-${quincena}`;
  if (mov.origenChecklist && typeof mov.origenChecklist.periodoKey === "string" && mov.origenChecklist.periodoKey) {
    return mov.origenChecklist.periodoKey === targetKey;
  }
  const fechaMov = String(mov.date || mov.fecha || "").slice(0, 10);
  if (!fechaMov) return false;

  const porDiaVencimiento = fechaCoincideConDiaPagoPrestamoMcp(fechaMov, prestamo);
  if (porDiaVencimiento) {
    return (
      porDiaVencimiento.year === Number(year) &&
      porDiaVencimiento.month === Number(month) &&
      porDiaVencimiento.quincena === quincena
    );
  }

  if (prestamo?.frecuenciaCuota === "Quincenal") {
    const parts = fechaMov.split("-").map(Number);
    if (parts.length >= 3 && parts[0] && parts[1] && parts[2]) {
      const [my, mm, md] = parts;
      const dias = obtenerDiasPagoPrestamoMcp(prestamo);
      const corteQ1 = dias.length >= 2 ? dias[0] : 15;
      const movQ = md <= corteQ1 ? "Q1" : "Q2";
      return my === Number(year) && mm === Number(month) && movQ === quincena;
    }
  }
  const info = clasificarFechaMcp(fechaMov, diasCobro);
  return Boolean(
    info &&
    info.year === Number(year) &&
    info.month === Number(month) &&
    info.quincena === quincena
  );
}

function obtenerPagosCuotasPrestamoMcp(prestamo, movimientos = []) {
  if (!prestamo) {
    return { pagosCuota: [], count: 0, totalPagadoCuotas: 0, totalPagadoTodos: 0 };
  }
  const pagosCuota = [];
  let totalPagadoCuotas = 0;
  let totalPagadoTodos = 0;
  for (const m of movimientos || []) {
    if (!m || (m.category !== "Pago de préstamo" && m.type !== "Pago de préstamo")) continue;
    const coincide =
      m.prestamoId === prestamo.id ||
      (m.prestamoNumero && prestamo.numero && String(m.prestamoNumero) === String(prestamo.numero));
    if (!coincide) continue;
    const am = Number(m.amount ?? m.monto) || 0;
    if (am <= 0) continue;
    totalPagadoTodos += am;
    if (m.esAbonoCapital !== true) {
      pagosCuota.push(m);
      totalPagadoCuotas += am;
    }
  }
  return {
    pagosCuota,
    count: pagosCuota.length,
    totalPagadoCuotas: round2Mcp(totalPagadoCuotas),
    totalPagadoTodos: round2Mcp(totalPagadoTodos),
  };
}

function obtenerTotalCuotasPrestamoMcp(prestamo) {
  if (!prestamo) return null;
  if (prestamo.frecuenciaCuota === "Fecha límite") return 1;
  if (prestamo.frecuenciaCuota === "Personalizado") {
    const validas = (prestamo.cuotasPersonalizadas || []).filter((c) => c && c.fecha).length;
    if (validas > 0) return validas;
  }
  if (prestamo.cantidadCuotas != null && Number(prestamo.cantidadCuotas) > 0) {
    return Math.round(Number(prestamo.cantidadCuotas));
  }
  if (prestamo.plazo != null && Number(prestamo.plazo) > 0) {
    const plazoNum = Number(prestamo.plazo);
    const unidad = prestamo.plazoUnidad || "meses";
    if (prestamo.frecuenciaCuota === "Quincenal") {
      if (unidad === "años") return Math.round(plazoNum * 24);
      if (unidad === "quincenas") return Math.round(plazoNum);
      return Math.round(plazoNum * 2);
    }
    return unidad === "años" ? Math.round(plazoNum * 12) : Math.round(plazoNum);
  }
  return null;
}

/**
 * Primer pago explícito (`fechaPrimerPago`, opcional) de un préstamo Mensual o Quincenal.
 * Devuelve null si está vacío o es inválido: en ese caso rige el cálculo por `fechaInicio`.
 */
function obtenerPrimerPagoPrestamoMcp(prestamo) {
  const frecuencia = prestamo?.frecuenciaCuota || "Mensual";
  if (frecuencia !== "Mensual" && frecuencia !== "Quincenal") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(prestamo?.fechaPrimerPago || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day !== ajustarDiaNumeroAlMesMcp(year, month, day)) return null;
  const dias = obtenerDiasPagoPrestamoMcp(prestamo);
  const corteQ1 = frecuencia === "Quincenal" && dias.length >= 2 ? dias[0] : 15;
  return { year, month, day, quincena: day <= corteQ1 ? "Q1" : "Q2", fecha: match[0] };
}

// Posición de una cuota en el calendario: quincenas corridas si es Quincenal, meses corridos si es Mensual.
function indiceCuotaCalendarioMcp(prestamo, year, month, quincena) {
  const idx = indicePeriodoQMcp(year, month, quincena);
  return prestamo.frecuenciaCuota === "Quincenal" ? idx : Math.floor(idx / 2);
}

/**
 * Con `fechaPrimerPago`, el calendario es fijo: empieza en esa fecha y tiene exactamente
 * el total de cuotas del préstamo. Sin ella, no impone ningún límite.
 */
function cuotaDentroDeCalendarioPrestamoMcp(prestamo, year, month, quincena) {
  const primer = obtenerPrimerPagoPrestamoMcp(prestamo);
  if (!primer) return true;
  const offset =
    indiceCuotaCalendarioMcp(prestamo, year, month, quincena) -
    indiceCuotaCalendarioMcp(prestamo, primer.year, primer.month, primer.quincena);
  const total = obtenerTotalCuotasPrestamoMcp(prestamo);
  return offset >= 0 && (total == null || offset < total);
}

// Origen de una cuota movida: "M-AAAA" (mensual) o "M-AAAA-Qn" (quincenal).
function parsearOrigenCuotaMcp(origenKey) {
  const match = /^(\d{1,2})-(\d{4})(?:-(Q[12]))?$/.exec(String(origenKey || ""));
  return match ? { year: Number(match[2]), month: Number(match[1]), quincena: match[3] || "Q1" } : null;
}

/**
 * Solo para préstamos con `fechaPrimerPago`: indica si la cuota existe en el calendario y sigue
 * vigente (pendiente o pagada en su lugar). Cada pago cuenta para su cuota de origen aunque se haya
 * movido; los pagos sin cuota propia (ej. adelantados) descuentan las últimas cuotas pendientes.
 */
function cuotaVigenteEnCalendarioMcp(prestamo, year, month, quincena, pagosCuota, diasCobro) {
  if (!cuotaDentroDeCalendarioPrestamoMcp(prestamo, year, month, quincena)) return false;
  const total = obtenerTotalCuotasPrestamoMcp(prestamo);
  if (total == null) return true;

  const primer = obtenerPrimerPagoPrestamoMcp(prestamo);
  const inicio = indiceCuotaCalendarioMcp(prestamo, primer.year, primer.month, primer.quincena);
  const fin = inicio + total;
  const objetivo = indiceCuotaCalendarioMcp(prestamo, year, month, quincena);
  const montoCuota = Number(prestamo.cuota) || 0;

  const abonadoPorCuota = new Map();
  let pagosSueltos = 0;
  for (const mv of pagosCuota) {
    const itemKey = String(mv.origenChecklist?.itemKey || "");
    const origen = itemKey.includes("-mov-") ? parsearOrigenCuotaMcp(itemKey.split("-mov-").pop()) : null;
    let idx = null;
    if (origen) {
      idx = indiceCuotaCalendarioMcp(prestamo, origen.year, origen.month, origen.quincena);
    } else {
      const pIdx = indicePeriodoDeMovimientoPrestamoMcp(mv, diasCobro, prestamo);
      if (pIdx !== null) idx = prestamo.frecuenciaCuota === "Quincenal" ? pIdx : Math.floor(pIdx / 2);
    }
    const abonado = abonadoPorCuota.get(idx) || 0;
    if (idx === null || idx < inicio || idx >= fin || abonado >= montoCuota - 0.01) {
      pagosSueltos += 1;
    } else {
      abonadoPorCuota.set(idx, abonado + (Number(mv.amount ?? mv.monto) || 0));
    }
  }
  if (abonadoPorCuota.has(objetivo)) return true;

  let pendientesDespues = 0;
  for (let idx = objetivo + 1; idx < fin; idx++) {
    if (!abonadoPorCuota.has(idx)) pendientesDespues += 1;
  }
  return pendientesDespues >= pagosSueltos;
}

function indicePeriodoDeMovimientoPrestamoMcp(mv, diasCobro, prestamo) {
  if (!mv) return null;
  if (mv.origenChecklist && typeof mv.origenChecklist.periodoKey === "string") {
    const match = mv.origenChecklist.periodoKey.match(/^(\d{4})-(\d{1,2})-(Q[12])$/);
    if (match) return indicePeriodoQMcp(Number(match[1]), Number(match[2]), match[3]);
  }
  const fechaMov = String(mv.date || mv.fecha || "").slice(0, 10);
  if (!fechaMov) return null;

  const porDiaVencimiento = fechaCoincideConDiaPagoPrestamoMcp(fechaMov, prestamo);
  if (porDiaVencimiento) {
    return indicePeriodoQMcp(porDiaVencimiento.year, porDiaVencimiento.month, porDiaVencimiento.quincena);
  }

  if (prestamo?.frecuenciaCuota === "Quincenal") {
    const parts = fechaMov.split("-").map(Number);
    if (parts.length >= 3 && parts[0] && parts[1] && parts[2]) {
      const dias = obtenerDiasPagoPrestamoMcp(prestamo);
      const corteQ1 = dias.length >= 2 ? dias[0] : 15;
      return indicePeriodoQMcp(parts[0], parts[1], parts[2] <= corteQ1 ? "Q1" : "Q2");
    }
  }
  const info = clasificarFechaMcp(fechaMov, diasCobro);
  return info ? indicePeriodoQMcp(info.year, info.month, info.quincena) : null;
}

function cuotaMensualYaCubiertaEnOtroPeriodoMcp(prestamo, year, month, movimientos = [], diasCobro = [15, 30]) {
  if (!prestamo || !Array.isArray(movimientos) || movimientos.length === 0) return null;
  const y = Number(year);
  const m = Number(month);
  const targetMonthIdx = y * 12 + (m - 1);

  for (const mv of movimientos) {
    if (!movimientoPerteneceAPrestamoMcp(mv, prestamo)) continue;
    if (mv.esAbonoCapital === true) continue;

    const pIdx = indicePeriodoDeMovimientoPrestamoMcp(mv, diasCobro, prestamo);
    const movMonthIdx = pIdx !== null ? Math.floor(pIdx / 2) : null;
    if (movMonthIdx === targetMonthIdx) continue;

    const desc = String(mv.description || mv.descripcion || "");
    const ref = extraerMesCuotaCubiertaEnDescripcionMcp(desc);
    if (!ref || ref.month !== m) continue;

    if (ref.year != null) {
      if (ref.year === y) return mv;
      continue;
    }

    const fechaMov = String(mv.date || mv.fecha || "").slice(0, 10);
    const parts = fechaMov.split("-").map(Number);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      const movY = parts[0];
      const movM = parts[1];
      const impliedYear = ref.month < movM ? movY + 1 : movY;
      if (impliedYear === y) return mv;
    }
  }
  return null;
}

function estaPrestamoQuincenalActivoEnPeriodoMcp(prestamo, year, month, quincena, opciones = {}) {
  if (!prestamo || prestamo.frecuenciaCuota !== "Quincenal") return false;
  if (!(Number(prestamo.cuota) > 0)) return false;

  const y = Number(year);
  const m = Number(month);
  if (!y || !m) return false;
  const targetIdx = indicePeriodoQMcp(y, m, quincena);

  const diasCobro = opciones.diasCobro || [15, 30];
  const hoyP = opciones.periodoHoy || null;
  const hoyIdx = hoyP ? indicePeriodoQMcp(hoyP.year, hoyP.month, hoyP.quincena) : null;

  if (obtenerPrimerPagoPrestamoMcp(prestamo)) {
    if (!cuotaDentroDeCalendarioPrestamoMcp(prestamo, y, m, quincena)) return false;
    if (hoyIdx !== null && targetIdx < hoyIdx) return true;
    const pagos = obtenerPagosCuotasPrestamoMcp(prestamo, opciones.movimientos || []).pagosCuota;
    return cuotaVigenteEnCalendarioMcp(prestamo, y, m, quincena, pagos, diasCobro);
  }

  const totalCuotas = obtenerTotalCuotasPrestamoMcp(prestamo);

  let startIdx = null;
  if (prestamo.fechaInicio && typeof prestamo.fechaInicio === "string") {
    const parts = prestamo.fechaInicio.split("-").map(Number);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      const [sy, sm, sd] = parts;
      const startQIdx = sd && sd >= 16 ? 1 : 0;
      startIdx = sy * 24 + (sm - 1) * 2 + startQIdx;
    }
  }

  if (hoyIdx !== null && targetIdx < hoyIdx) {
    if (startIdx != null) {
      const offset = targetIdx - startIdx;
      if (offset < 0) return false;
      if (totalCuotas != null && offset >= totalCuotas) return false;
    }
    return true;
  }

  if (startIdx != null && targetIdx < startIdx) return false;

  const movimientos = opciones.movimientos;
  const { pagosCuota } = Array.isArray(movimientos)
    ? obtenerPagosCuotasPrestamoMcp(prestamo, movimientos)
    : { pagosCuota: [] };
  const cuotasPagadas = pagosCuota.length;

  const periodIndicesPagados = new Set();
  for (const mv of pagosCuota) {
    const pIdx = indicePeriodoDeMovimientoPrestamoMcp(mv, diasCobro, prestamo);
    if (pIdx !== null) periodIndicesPagados.add(pIdx);
  }

  if (periodIndicesPagados.has(targetIdx)) {
    return true;
  }

  if (totalCuotas != null && cuotasPagadas >= totalCuotas) {
    return false;
  }
  if (totalCuotas == null) return true;

  const restantes = Math.max(0, totalCuotas - cuotasPagadas);
  if (restantes <= 0) return false;

  const firstCandidate = hoyIdx !== null ? Math.max(startIdx ?? hoyIdx, hoyIdx) : (startIdx ?? targetIdx);
  if (targetIdx < firstCandidate) return false;

  let pagadosEnRango = 0;
  for (const pIdx of periodIndicesPagados) {
    if (pIdx >= firstCandidate && pIdx < targetIdx) pagadosEnRango += 1;
  }
  const unpaidBeforeTarget = (targetIdx - firstCandidate) - pagadosEnRango;
  return unpaidBeforeTarget >= 0 && unpaidBeforeTarget < restantes;
}

function obtenerDiaPagoQuincenalEnMesMcp(prestamo, year, month, quincena) {
  const primer = obtenerPrimerPagoPrestamoMcp(prestamo);
  if (primer && primer.year === Number(year) && primer.month === Number(month) && primer.quincena === quincena) {
    return primer.day;
  }
  const dias = obtenerDiasPagoPrestamoMcp(prestamo);
  const rawDia = quincena === "Q2" ? (dias[1] ?? dias[0] ?? 30) : (dias[0] ?? 15);
  return ajustarDiaNumeroAlMesMcp(year, month, rawDia);
}

function obtenerQuincenaMensualPrestamoMcp(prestamo, year, month, { esPasado = false } = {}) {
  const primer = obtenerPrimerPagoPrestamoMcp(prestamo);
  if (primer && primer.year === Number(year) && primer.month === Number(month)) {
    return { quincena: primer.quincena, dia: primer.day, diaSinRegistrar: false, notaDiaPago: null };
  }
  const diasRegistrados = obtenerDiasPagoPrestamoMcp(prestamo);
  const tieneDiaRegistrado = diasRegistrados.length > 0;

  if (!esPasado && tieneDiaRegistrado) {
    const rawDia = diasRegistrados[0];
    return {
      quincena: rawDia <= 15 ? "Q1" : "Q2",
      dia: ajustarDiaNumeroAlMesMcp(year, month, rawDia),
      diaSinRegistrar: false,
      notaDiaPago: null,
    };
  }

  let sd = null;
  if (prestamo?.fechaInicio && typeof prestamo.fechaInicio === "string") {
    const parts = prestamo.fechaInicio.split("-").map(Number);
    if (parts.length >= 3 && Number.isFinite(parts[2])) sd = parts[2];
  }
  const quincenaHistorica = sd && sd >= 15 ? "Q2" : "Q1";
  return {
    quincena: quincenaHistorica,
    dia: ajustarDiaNumeroAlMesMcp(year, month, sd || 1),
    diaSinRegistrar: !esPasado && !tieneDiaRegistrado,
    notaDiaPago: !esPasado && !tieneDiaRegistrado ? "día sin registrar" : null,
  };
}

function resolverCuotasPrestamoEnPeriodoMcp(
  prestamo,
  { year, month, quincena, movimientos = [], diasCobro = [15, 30], periodoHoy = null } = {}
) {
  if (!prestamo || esMicrocreditoPrestamoMcp(prestamo)) return [];
  if (prestamo.estado !== "Activo" && prestamo.estado !== "En mora") return [];

  const y = Number(year);
  const m = Number(month);
  if (!y || !m || (quincena !== "Q1" && quincena !== "Q2")) return [];

  const esPasado = Boolean(
    periodoHoy &&
    indicePeriodoQMcp(y, m, quincena) < indicePeriodoQMcp(periodoHoy.year, periodoHoy.month, periodoHoy.quincena)
  );

  const baseKey = `prestamo-${prestamo.id}`;
  const ovKey = `${y}-${m}-${quincena}`;

  if (
    prestamo.presupuestoOverrides &&
    Object.prototype.hasOwnProperty.call(prestamo.presupuestoOverrides, ovKey)
  ) {
    const ovMonto = Number(prestamo.presupuestoOverrides[ovKey]);
    if (Number.isFinite(ovMonto) && ovMonto > 0) {
      const divididaOv = esCuotaDivididaEnMesMcp(prestamo, m, y);
      const keyOv =
        prestamo.frecuenciaCuota === "Quincenal" || divididaOv
          ? `prestamo-${prestamo.id}-${quincena}`
          : baseKey;
      return [
        {
          key: keyOv,
          monto: round2Mcp(ovMonto),
          fechaCuota: null,
          diaCuota: null,
          diaSinRegistrar: false,
          notaDiaPago: null,
          esPresupuestoOverride: true,
          esCuotaDividida: divididaOv,
          quincenaParte: divididaOv ? quincena : null,
          esCuotaQuincenal: prestamo.frecuenciaCuota === "Quincenal",
          cuotaPersonalizada: false,
          origenKey: null,
          tieneOverride: false,
        },
      ];
    }
    return [];
  }

  const { pagosCuota, totalPagadoTodos } = obtenerPagosCuotasPrestamoMcp(prestamo, movimientos);
  const evalSaldo = evaluarSaldoPrestamoMcp(prestamo, totalPagadoTodos);
  const saldoPendienteNum =
    evalSaldo.saldo !== null
      ? evalSaldo.saldo
      : Math.max((Number(prestamo.montoAprobado) || 0) - totalPagadoTodos, 0);

  if (!esPasado && evalSaldo.saldo !== null && evalSaldo.saldo <= 0.01 && totalPagadoTodos > 0.005) {
    return [];
  }

  const totalCuotas = obtenerTotalCuotasPrestamoMcp(prestamo);
  const primerPago = obtenerPrimerPagoPrestamoMcp(prestamo);

  // Personalizado
  if (prestamo.frecuenciaCuota === "Personalizado") {
    if (!esPasado && totalCuotas != null && pagosCuota.length >= totalCuotas) return [];
    const rowsValidas = (prestamo.cuotasPersonalizadas || []).filter(
      (c) => c && typeof c.fecha === "string" && c.fecha
    );
    if (rowsValidas.length === 0) return [];

    const sinMontoCount = rowsValidas.filter((c) => !(Number(c.monto) > 0)).length;
    const sumExplicit = rowsValidas.reduce((s, c) => s + (Number(c.monto) > 0 ? Number(c.monto) : 0), 0);
    const montoFallback =
      sinMontoCount > 0
        ? Math.max(saldoPendienteNum - Math.max(sumExplicit - totalPagadoTodos, 0), 0) / sinMontoCount
        : 0;

    const overridesPers = prestamo.cuotasPersonalizadasOverrides || {};
    const out = [];
    rowsValidas.forEach((c, idx) => {
      const fechaOverride = overridesPers[c.fecha];
      const fechaEfectiva = typeof fechaOverride === "string" && fechaOverride ? fechaOverride : c.fecha;
      const parts = String(fechaEfectiva).split("-").map(Number);
      if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return;
      const [cy, cm, cd] = parts;
      const qFecha = esPasado ? (cd && cd >= 15 ? "Q2" : "Q1") : (cd && cd <= 15 ? "Q1" : "Q2");
      if (cy !== y || cm !== m || qFecha !== quincena) return;

      const montoRow = Number(c.monto) > 0 ? Number(c.monto) : round2Mcp(montoFallback);
      if (!(montoRow > 0)) return;
      const key = rowsValidas.length > 1 ? `prestamo-${prestamo.id}-c${idx}-${c.fecha}` : baseKey;
      out.push({
        key,
        monto: round2Mcp(montoRow),
        fechaCuota: fechaEfectiva,
        diaCuota: cd || 1,
        diaSinRegistrar: false,
        notaDiaPago: null,
        esPresupuestoOverride: false,
        esCuotaDividida: false,
        quincenaParte: null,
        esCuotaQuincenal: false,
        cuotaPersonalizada: true,
        origenKey: c.fecha,
        tieneOverride: Boolean(fechaOverride),
      });
    });
    return out;
  }

  // Fecha límite (pago único)
  if (prestamo.frecuenciaCuota === "Fecha límite") {
    if (!prestamo.fechaLimite || typeof prestamo.fechaLimite !== "string") return [];
    const parts = prestamo.fechaLimite.split("-").map(Number);
    if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return [];
    const [cy, cm, cd] = parts;
    const qLim = esPasado ? (cd && cd >= 15 ? "Q2" : "Q1") : (cd && cd <= 15 ? "Q1" : "Q2");
    if (cy !== y || cm !== m || qLim !== quincena) return [];

    const montoUnico =
      evalSaldo.saldo !== null && evalSaldo.saldo > 0
        ? evalSaldo.saldo
        : Number(prestamo.montoAPagar) > 0
          ? Math.max(Number(prestamo.montoAPagar) - totalPagadoTodos, 0)
          : Number(prestamo.montoAprobado) > 0
            ? Math.max(Number(prestamo.montoAprobado) - totalPagadoTodos, 0)
            : Number(prestamo.cuota) || 0;

    if (!(montoUnico > 0)) return [];
    return [
      {
        key: baseKey,
        monto: round2Mcp(montoUnico),
        fechaCuota: prestamo.fechaLimite,
        diaCuota: cd || 1,
        diaSinRegistrar: false,
        notaDiaPago: null,
        esPresupuestoOverride: false,
        esCuotaDividida: false,
        quincenaParte: null,
        esCuotaQuincenal: false,
        cuotaPersonalizada: false,
        origenKey: null,
        tieneOverride: false,
      },
    ];
  }

  // Quincenal
  if (prestamo.frecuenciaCuota === "Quincenal") {
    const cuotaVal = Number(prestamo.cuota) || 0;
    if (!(cuotaVal > 0)) return [];

    const overridesMensuales = prestamo.quincenaOverrides || {};
    const origenKeyQ = `${m}-${y}-${quincena}`;
    const overrideEstaQRaw = overridesMensuales[origenKeyQ];
    const overrideEstaQ = overrideEstaQRaw && typeof overrideEstaQRaw === "object" ? overrideEstaQRaw : null;

    const out = [];
    const activo = estaPrestamoQuincenalActivoEnPeriodoMcp(prestamo, y, m, quincena, {
      movimientos,
      diasCobro,
      periodoHoy,
    });
    if (activo && !overrideEstaQ) {
      const diaQ = obtenerDiaPagoQuincenalEnMesMcp(prestamo, y, m, quincena);
      out.push({
        key: `prestamo-${prestamo.id}-${quincena}`,
        monto: round2Mcp(cuotaVal),
        fechaCuota: fechaYmdEnMesMcp(y, m, diaQ),
        diaCuota: diaQ,
        diaSinRegistrar: false,
        notaDiaPago: null,
        esPresupuestoOverride: false,
        esCuotaDividida: false,
        quincenaParte: quincena,
        esCuotaQuincenal: true,
        cuotaPersonalizada: false,
        origenKey: origenKeyQ,
        tieneOverride: false,
      });
    }

    const sinCuotasRestantesQ = !esPasado && totalCuotas != null && pagosCuota.length >= totalCuotas;
    for (const [oKey, destino] of Object.entries(overridesMensuales)) {
      if (!destino || typeof destino !== "object") continue;
      if (destino.year !== y || destino.month !== m || destino.quincena !== quincena) continue;
      const movKey = `prestamo-${prestamo.id}-mov-${oKey}`;
      if (primerPago) {
        const origen = parsearOrigenCuotaMcp(oKey);
        if (origen && !cuotaVigenteEnCalendarioMcp(prestamo, origen.year, origen.month, origen.quincena, pagosCuota, diasCobro)) continue;
      } else if (sinCuotasRestantesQ) {
        const hayPagoEnPeriodo = pagosCuota.some(
          (mv) =>
            (mv.origenChecklist?.itemKey === movKey && mv.origenChecklist?.periodoKey === `${y}-${m}-${quincena}`) ||
            movimientoPerteneceAPeriodoPrestamoMcp(mv, y, m, quincena, diasCobro, prestamo)
        );
        if (!hayPagoEnPeriodo) continue;
      }
      const diaQ = obtenerDiaPagoQuincenalEnMesMcp(prestamo, y, m, quincena);
      out.push({
        key: movKey,
        monto: round2Mcp(cuotaVal),
        fechaCuota: destino.fecha || fechaYmdEnMesMcp(y, m, diaQ),
        diaCuota: diaQ,
        diaSinRegistrar: false,
        notaDiaPago: null,
        esPresupuestoOverride: false,
        esCuotaDividida: false,
        quincenaParte: quincena,
        esCuotaQuincenal: true,
        cuotaPersonalizada: false,
        origenKey: oKey,
        tieneOverride: true,
      });
    }
    return out;
  }

  // Mensual
  const cuotaVal = Number(prestamo.cuota) || 0;
  if (!(cuotaVal > 0)) return [];

  let sy = null;
  let sm = null;
  if (prestamo.fechaInicio && typeof prestamo.fechaInicio === "string") {
    const parts = prestamo.fechaInicio.split("-").map(Number);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      sy = parts[0];
      sm = parts[1];
    }
  }

  let activo = false;
  if (primerPago) {
    activo = esPasado
      ? cuotaDentroDeCalendarioPrestamoMcp(prestamo, y, m, quincena)
      : cuotaVigenteEnCalendarioMcp(prestamo, y, m, quincena, pagosCuota, diasCobro);
  } else if (esPasado) {
    const mesesHistoricos =
      prestamo.plazo != null && Number(prestamo.plazo) > 0
        ? prestamo.plazoUnidad === "años"
          ? Number(prestamo.plazo) * 12
          : Number(prestamo.plazo)
        : 0;
    if (sy && sm && mesesHistoricos > 0) {
      const offset = (y - sy) * 12 + (m - sm);
      activo = offset >= 0 && offset < mesesHistoricos;
    }
  } else {
    const cuotasPagadas = pagosCuota.length;
    const targetMonthIdx = y * 12 + (m - 1);
    const startMonthIdx = sy && sm ? sy * 12 + (sm - 1) : null;
    const hoyMonthIdx = periodoHoy ? periodoHoy.year * 12 + (periodoHoy.month - 1) : null;

    const monthIndicesPagados = new Set();
    for (const mv of pagosCuota) {
      const pIdx = indicePeriodoDeMovimientoPrestamoMcp(mv, diasCobro, prestamo);
      if (pIdx !== null) monthIndicesPagados.add(Math.floor(pIdx / 2));
    }

    if (monthIndicesPagados.has(targetMonthIdx)) {
      activo = true;
    } else if (totalCuotas != null && cuotasPagadas >= totalCuotas) {
      activo = false;
    } else if (startMonthIdx !== null && targetMonthIdx < startMonthIdx) {
      activo = false;
    } else if (totalCuotas == null) {
      activo = true;
    } else {
      const offsetCalendario = startMonthIdx !== null ? targetMonthIdx - startMonthIdx : 0;
      const tieneCantidadCuotasExplicita =
        prestamo.cantidadCuotas != null && Number(prestamo.cantidadCuotas) > 0;
      if (startMonthIdx !== null && offsetCalendario >= totalCuotas && !tieneCantidadCuotasExplicita) {
        activo = false;
      } else {
        const restantes = Math.max(0, totalCuotas - cuotasPagadas);
        if (restantes <= 0) {
          activo = false;
        } else {
          const firstCandidateMonth =
            hoyMonthIdx !== null
              ? Math.max(startMonthIdx ?? hoyMonthIdx, hoyMonthIdx)
              : (startMonthIdx ?? targetMonthIdx);
          if (targetMonthIdx < firstCandidateMonth) {
            activo = false;
          } else {
            let pagadosEnRango = 0;
            for (const mIdx of monthIndicesPagados) {
              if (mIdx >= firstCandidateMonth && mIdx < targetMonthIdx) pagadosEnRango += 1;
            }
            const unpaidBeforeTarget = (targetMonthIdx - firstCandidateMonth) - pagadosEnRango;
            activo = unpaidBeforeTarget >= 0 && unpaidBeforeTarget < restantes;
          }
        }
      }
    }
  }

  const overridesMensuales = prestamo.quincenaOverrides || {};
  const overrideEsteMesRaw = overridesMensuales[`${m}-${y}`];
  const overrideEsteMes = overrideEsteMesRaw && typeof overrideEsteMesRaw === "object" ? overrideEsteMesRaw : null;

  // Si el primer pago cae en la 2da quincena, ese mes no se divide: no hay cuota antes de esa fecha.
  const primerMesSoloQ2 =
    primerPago && primerPago.quincena === "Q2" && primerPago.year === y && primerPago.month === m;
  const dividida = esCuotaDivididaEnMesMcp(prestamo, m, y) && !primerMesSoloQ2;
  const q1Monto = prestamo.cuotaQ1 != null ? Number(prestamo.cuotaQ1) : Math.round(cuotaVal / 2);
  const q2Monto = prestamo.cuotaQ2 != null ? Number(prestamo.cuotaQ2) : cuotaVal - q1Monto;

  const infoMensual = obtenerQuincenaMensualPrestamoMcp(prestamo, y, m, { esPasado });
  const out = [];

  const cuotaNormalCubiertaEnOtroPeriodo = !esPasado
    ? cuotaMensualYaCubiertaEnOtroPeriodoMcp(prestamo, y, m, movimientos, diasCobro)
    : null;

  if (activo && !overrideEsteMes && !cuotaNormalCubiertaEnOtroPeriodo) {
    if (dividida) {
      const montoQ = quincena === "Q1" ? q1Monto : q2Monto;
      if (montoQ > 0) {
        const diaDef = quincena === "Q1" ? 1 : 15;
        out.push({
          key: `prestamo-${prestamo.id}-${quincena}`,
          monto: round2Mcp(montoQ),
          fechaCuota: fechaYmdEnMesMcp(y, m, diaDef),
          diaCuota: diaDef,
          diaSinRegistrar: false,
          notaDiaPago: null,
          esPresupuestoOverride: false,
          esCuotaDividida: true,
          quincenaParte: quincena,
          esCuotaQuincenal: false,
          cuotaPersonalizada: false,
          origenKey: `${m}-${y}`,
          tieneOverride: false,
        });
      }
    } else if (infoMensual.quincena === quincena) {
      out.push({
        key: baseKey,
        monto: round2Mcp(cuotaVal),
        fechaCuota: fechaYmdEnMesMcp(y, m, infoMensual.dia),
        diaCuota: infoMensual.dia,
        diaSinRegistrar: infoMensual.diaSinRegistrar,
        notaDiaPago: infoMensual.notaDiaPago,
        esPresupuestoOverride: false,
        esCuotaDividida: false,
        quincenaParte: null,
        esCuotaQuincenal: false,
        cuotaPersonalizada: false,
        origenKey: `${m}-${y}`,
        tieneOverride: false,
      });
    }
  }

  const sinCuotasRestantesM = !esPasado && totalCuotas != null && pagosCuota.length >= totalCuotas;
  for (const [oKey, destino] of Object.entries(overridesMensuales)) {
    if (!destino || typeof destino !== "object") continue;
    if (destino.year !== y || destino.month !== m || destino.quincena !== quincena) continue;
    const movKey = `prestamo-${prestamo.id}-mov-${oKey}`;
    if (primerPago) {
      const origen = parsearOrigenCuotaMcp(oKey);
      if (origen && !cuotaVigenteEnCalendarioMcp(prestamo, origen.year, origen.month, origen.quincena, pagosCuota, diasCobro)) continue;
    } else if (sinCuotasRestantesM) {
      const hayPagoEnPeriodo = pagosCuota.some(
        (mv) =>
          (mv.origenChecklist?.itemKey === movKey && mv.origenChecklist?.periodoKey === `${y}-${m}-${quincena}`) ||
          movimientoPerteneceAPeriodoPrestamoMcp(mv, y, m, quincena, diasCobro, prestamo)
      );
      if (!hayPagoEnPeriodo) continue;
    }
    const montoMov = dividida ? (quincena === "Q1" ? q1Monto : q2Monto) : cuotaVal;
    if (!(montoMov > 0)) continue;
    out.push({
      key: movKey,
      monto: round2Mcp(montoMov),
      fechaCuota: destino.fecha || fechaYmdEnMesMcp(y, m, infoMensual.dia),
      diaCuota: infoMensual.dia,
      diaSinRegistrar: false,
      notaDiaPago: null,
      esPresupuestoOverride: false,
      esCuotaDividida: dividida,
      quincenaParte: dividida ? quincena : null,
      esCuotaQuincenal: false,
      cuotaPersonalizada: false,
      origenKey: oKey,
      tieneOverride: true,
    });
  }

  return out;
}

function calcularMontoPresupuestadoPrestamoEnPeriodoMcp(prestamo, opciones = {}) {
  const cuotas = resolverCuotasPrestamoEnPeriodoMcp(prestamo, opciones);
  return round2Mcp(cuotas.reduce((sum, c) => sum + (Number(c.monto) || 0), 0));
}

function asignarPagosACuotasEnPeriodoMcp(
  prestamo,
  cuotasProgramadas = [],
  movimientos = [],
  checkItems = {},
  periodo = {},
  diasCobro = [15, 30]
) {
  const porCuotaKey = {};
  const periodoKey = periodo.periodoKey || `${Number(periodo.year)}-${Number(periodo.month)}-${periodo.quincena}`;

  for (const c of cuotasProgramadas) {
    porCuotaKey[c.key] = {
      movimientos: [],
      montoPagado: 0,
      montoCuota: round2Mcp(Number(c.monto) || 0),
      montoFaltante: round2Mcp(Number(c.monto) || 0),
      estadoPago: "pendiente",
      esPagoParcial: false,
      ultimaFecha: null,
      ultimoMetodo: null,
      enlazadoExplicitamente: false,
    };
  }

  const cuotasKeysSet = new Set(cuotasProgramadas.map((c) => c.key));

  // Recolectar movimientos reales de pago de este préstamo que pertenecen a este periodo
  const movsPeriodo = [];
  for (const m of movimientos || []) {
    if (!movimientoPerteneceAPrestamoMcp(m, prestamo)) continue;
    if (m.esAbonoCapital === true) continue;
    if (!movimientoPerteneceAPeriodoPrestamoMcp(m, periodo.year, periodo.month, periodo.quincena, diasCobro, prestamo)) {
      continue;
    }
    movsPeriodo.push(m);
  }

  movsPeriodo.sort((a, b) => String(a.date || a.fecha || "").localeCompare(String(b.date || b.fecha || "")));

  const asignadosMovIds = new Set();
  const registrarEnCuota = (cuotaKey, m, explicito) => {
    const slot = porCuotaKey[cuotaKey];
    if (!slot) return;
    const am = Number(m.amount ?? m.monto) || 0;
    slot.movimientos.push(m);
    slot.montoPagado = round2Mcp(slot.montoPagado + am);
    const fechaMov = String(m.date || m.fecha || "").slice(0, 10) || null;
    if (fechaMov && (!slot.ultimaFecha || fechaMov >= slot.ultimaFecha)) {
      slot.ultimaFecha = fechaMov;
      if (m.metodoPago) slot.ultimoMetodo = m.metodoPago;
    }
    if (explicito) slot.enlazadoExplicitamente = true;
    asignadosMovIds.add(m.id || m);
  };

  // 1) Enlace explícito: origenChecklist.itemKey o movimientoId/movimientoIds en checkItems
  const movIdACuotaEnCheck = new Map();
  for (const c of cuotasProgramadas) {
    const saved = checkItems?.[c.key];
    if (!saved || saved.eliminado === true) continue;
    if (typeof saved.movimientoId === "string" && saved.movimientoId && !movIdACuotaEnCheck.has(saved.movimientoId)) {
      movIdACuotaEnCheck.set(saved.movimientoId, c.key);
    }
    if (Array.isArray(saved.movimientoIds)) {
      for (const mid of saved.movimientoIds) {
        if (typeof mid === "string" && mid && !movIdACuotaEnCheck.has(mid)) {
          movIdACuotaEnCheck.set(mid, c.key);
        }
      }
    }
  }

  for (const m of movsPeriodo) {
    const orig = m.origenChecklist;
    if (orig && orig.periodoKey === periodoKey && typeof orig.itemKey === "string" && cuotasKeysSet.has(orig.itemKey)) {
      registrarEnCuota(orig.itemKey, m, true);
      continue;
    }
    if (m.id && movIdACuotaEnCheck.has(m.id)) {
      const targetKey = movIdACuotaEnCheck.get(m.id);
      if (cuotasKeysSet.has(targetKey)) {
        registrarEnCuota(targetKey, m, true);
      }
    }
  }

  // 2) Pagos sin enlace explícito: emparejar 1-a-1 con cuota aún descubierta (nunca cubrir dos cuotas con un mismo pago)
  const sinAsignar = movsPeriodo.filter((m) => !asignadosMovIds.has(m.id || m));
  const pagosSinCuota = [];

  for (const m of sinAsignar) {
    const orig = m.origenChecklist;
    if (orig && typeof orig.itemKey === "string" && orig.itemKey && !cuotasKeysSet.has(orig.itemKey)) {
      pagosSinCuota.push(m);
      continue;
    }

    const am = Number(m.amount ?? m.monto) || 0;
    const candidatas = cuotasProgramadas.filter((c) => {
      const slot = porCuotaKey[c.key];
      return slot && slot.montoPagado < slot.montoCuota - 0.01;
    });

    if (candidatas.length === 0) {
      pagosSinCuota.push(m);
      continue;
    }

    let elegida = null;
    if (candidatas.length === 1) {
      elegida = candidatas[0];
    } else {
      const fechaMov = String(m.date || m.fecha || "").slice(0, 10);
      const exactFecha = candidatas.find((c) => c.fechaCuota && c.fechaCuota === fechaMov);
      if (exactFecha) {
        elegida = exactFecha;
      } else {
        const movidas = candidatas.filter((c) => c.tieneOverride || c.key.includes("-mov-"));
        const normales = candidatas.filter((c) => !c.tieneOverride && !c.key.includes("-mov-"));
        const savedMatch = candidatas.find((c) => checkItems?.[c.key]?.pagado === true);
        if (savedMatch) {
          elegida = savedMatch;
        } else if (movidas.length === 1 && fechaMov && periodo.year && periodo.month) {
          const [fy, fm] = fechaMov.split("-").map(Number);
          if (fy < Number(periodo.year) || (fy === Number(periodo.year) && fm < Number(periodo.month))) {
            elegida = movidas[0];
          }
        }
        if (!elegida) {
          const exactMonto = candidatas.find((c) => Math.abs((Number(c.monto) || 0) - am) <= 0.05);
          elegida = exactMonto || normales[0] || candidatas[0];
        }
      }
    }

    if (elegida) {
      registrarEnCuota(elegida.key, m, false);
    } else {
      pagosSinCuota.push(m);
    }
  }

  for (const c of cuotasProgramadas) {
    const slot = porCuotaKey[c.key];
    if (!slot) continue;
    const saved = checkItems?.[c.key] || {};
    const cuotaEfectiva =
      saved.montoOverride != null && Number.isFinite(Number(saved.montoOverride))
        ? round2Mcp(Number(saved.montoOverride))
        : slot.montoCuota;
    slot.montoCuota = cuotaEfectiva;
    slot.montoFaltante = round2Mcp(Math.max(cuotaEfectiva - slot.montoPagado, 0));
    if (slot.montoPagado <= 0.005) {
      slot.estadoPago = "pendiente";
      slot.esPagoParcial = false;
    } else if (cuotaEfectiva > 0 && slot.montoPagado < cuotaEfectiva - 0.01) {
      slot.estadoPago = "parcial";
      slot.esPagoParcial = true;
    } else {
      slot.estadoPago = "pagado";
      slot.esPagoParcial = false;
      slot.montoFaltante = 0;
    }
  }

  return { porCuotaKey, pagosSinCuota };
}

const NOMBRES_MESES_LARGOS_MCP = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function etiquetaQuincenaLargaMcp(year, month, quincena) {
  return `${quincena === "Q1" ? "1ra" : "2da"} quincena de ${NOMBRES_MESES_LARGOS_MCP[month - 1]} ${year}`;
}

function sinClaveMcp(obj, clave) {
  const copia = { ...(obj || {}) };
  delete copia[clave];
  return copia;
}

function compararPeriodosQuincenaMcp(a, b) {
  return indicePeriodoQMcp(a.year, a.month, a.quincena) - indicePeriodoQMcp(b.year, b.month, b.quincena);
}

/**
 * Cuotas que aún se deben pero que un dato guardado saca de (year, month, quincena):
 * monto en 0, marca de eliminada o cambio a otra quincena. Solo informa: no suman al total
 * ni cambian las cuotas programadas. Cada una indica el dato exacto que la oculta y cómo
 * restaurarla (`restaurar`); `restaurable` es false si quitar el dato no la devolvería aquí.
 */
function resolverCuotasOcultasPrestamoEnPeriodoMcp(
  prestamo,
  {
    year,
    month,
    quincena,
    movimientos = [],
    diasCobro = [15, 30],
    periodoHoy = null,
    checkItems = {},
    nombres = [],
  } = {}
) {
  if (!prestamo || esMicrocreditoPrestamoMcp(prestamo) || prestamo.cerradoSinPago === true) return [];
  if (prestamo.estado !== "Activo" && prestamo.estado !== "En mora") return [];
  const y = Number(year);
  const m = Number(month);
  if (!y || !m || (quincena !== "Q1" && quincena !== "Q2")) return [];

  const hoyP = periodoHoy;
  const esPasado = Boolean(hoyP && compararPeriodosQuincenaMcp({ year: y, month: m, quincena }, hoyP) < 0);
  const base = {
    ...prestamo,
    quincenaOverrides: prestamo.quincenaOverrides || {},
    cuotasPersonalizadasOverrides: prestamo.cuotasPersonalizadasOverrides || {},
  };
  const ovKey = `${y}-${m}-${quincena}`;
  const aqui = etiquetaQuincenaLargaMcp(y, m, quincena);
  const items = checkItems || {};
  const resolver = (p, per) =>
    resolverCuotasPrestamoEnPeriodoMcp(p, { ...per, movimientos, diasCobro, periodoHoy: hoyP });
  const abonadoDe = (p, per, cuotas, check) => {
    const { porCuotaKey } = asignarPagosACuotasEnPeriodoMcp(p, cuotas, movimientos, check || {}, per, diasCobro);
    return (key) => porCuotaKey[key]?.montoPagado || 0;
  };

  const ocultas = [];
  const agregar = (cuota, abonado, datos) => {
    const monto = round2Mcp(cuota.monto);
    if (!(monto > 0) || abonado >= monto - 0.01) return;
    ocultas.push({
      itemKey: cuota.key,
      fechaCuota: cuota.fechaCuota || null,
      monto,
      montoPagado: round2Mcp(abonado),
      montoFaltante: round2Mcp(monto - abonado),
      destino: null,
      restaurable: true,
      ...datos,
    });
  };

  const tieneOvMonto = Object.prototype.hasOwnProperty.call(base.presupuestoOverrides || {}, ovKey);
  const montoEnCero = tieneOvMonto && !(Number(base.presupuestoOverrides[ovKey]) > 0);
  const sinMonto = { ...base, presupuestoOverrides: sinClaveMcp(base.presupuestoOverrides, ovKey) };
  const periodo = { year: y, month: m, quincena };

  // 1) Monto en 0 en el presupuesto, o cuota eliminada / en 0 en el checklist
  const delPeriodo = montoEnCero ? sinMonto : base;
  const cuotasPeriodo = resolver(delPeriodo, periodo);
  const abonadoAqui = abonadoDe(delPeriodo, periodo, cuotasPeriodo, items);
  for (const c of cuotasPeriodo) {
    const abonado = abonadoAqui(c.key);
    const claveEliminada = [c.key, ...nombres].find((k) => k && items[k]?.eliminado === true);
    const montoCheck = items[c.key]?.montoOverride;
    if (montoEnCero) {
      agregar(c, abonado, {
        tipoOcultamiento: "monto_en_cero",
        motivo: `El presupuesto guarda un monto en 0 para la ${aqui}.`,
        datoGuardado: `presupuestoOverrides["${ovKey}"]`,
        restaurar: { tipo: "presupuesto" },
      });
    } else if (claveEliminada) {
      agregar(c, abonado, {
        tipoOcultamiento: "eliminada",
        motivo: `La cuota está marcada como eliminada en el checklist de la ${aqui}.`,
        datoGuardado: `checklistPagos["${ovKey}"].items["${claveEliminada}"].eliminado`,
        restaurar: { tipo: "eliminado", clave: claveEliminada },
      });
    } else if (montoCheck != null && !(Number(montoCheck) > 0) && abonado <= 0.005) {
      agregar(c, abonado, {
        tipoOcultamiento: "monto_en_cero",
        motivo: `El checklist guarda un monto en 0 para esta cuota en la ${aqui}.`,
        datoGuardado: `checklistPagos["${ovKey}"].items["${c.key}"].montoOverride`,
        restaurar: { tipo: "montoChecklist", clave: c.key },
      });
    }
  }
  // Un monto escrito a mano (> 0) ya representa la cuota de esta quincena
  if (tieneOvMonto && !montoEnCero) return ocultas;

  const frecuencia = base.frecuenciaCuota || "Mensual";
  const { pagosCuota } = obtenerPagosCuotasPrestamoMcp(base, movimientos);
  const totalCuotas = obtenerTotalCuotasPrestamoMcp(base);

  const agregarMovida = ({ origenKey, destino, natural, montoBase, fechaBase, campo, tipo }) => {
    // Fuera de quincenas pasadas, si la cuota no existe ni sin el cambio, es que ya no se debe.
    if (!natural && (!esPasado || (totalCuotas != null && pagosCuota.length >= totalCuotas))) return;
    const movKey =
      tipo === "quincena" ? `prestamo-${base.id}-mov-${origenKey}` : natural?.key || `prestamo-${base.id}`;
    let cuotaDestino = null;
    let abonado = 0;
    if (destino) {
      const cuotasDestino = resolver(base, destino);
      cuotaDestino = cuotasDestino.find((c) => c.origenKey === origenKey && c.tieneOverride) || null;
      if (cuotaDestino) abonado = abonadoDe(base, destino, cuotasDestino, null)(cuotaDestino.key);
    }
    if (!cuotaDestino) {
      abonado = pagosCuota
        .filter((mv) => mv.origenChecklist?.itemKey === movKey)
        .reduce((suma, mv) => suma + (Number(mv.amount ?? mv.monto) || 0), 0);
    }
    const fechaDestino = destino?.fecha ? ` (${destino.fecha})` : "";
    agregar(
      {
        key: cuotaDestino?.key || movKey,
        monto: cuotaDestino?.monto || natural?.monto || montoBase,
        fechaCuota: natural?.fechaCuota || fechaBase,
      },
      abonado,
      {
        tipoOcultamiento: "movida",
        motivo: destino
          ? `La cuota fue movida a la ${etiquetaQuincenaLargaMcp(destino.year, destino.month, destino.quincena)}${fechaDestino}.`
          : "La cuota tiene guardado un cambio de quincena con un destino inválido.",
        datoGuardado: `${campo}["${origenKey}"]`,
        destino: destino
          ? { periodoKey: `${destino.year}-${destino.month}-${destino.quincena}`, fecha: destino.fecha || null }
          : null,
        restaurable: Boolean(natural),
        restaurar: { tipo, origenKey },
      }
    );
  };

  // 2) Cuota fija movida desde esta quincena hacia otra
  if (frecuencia === "Mensual" || frecuencia === "Quincenal") {
    const origenKey = frecuencia === "Quincenal" ? `${m}-${y}-${quincena}` : `${m}-${y}`;
    const guardado = base.quincenaOverrides[origenKey];
    if (guardado && typeof guardado === "object") {
      const valido =
        Number.isInteger(guardado.year) &&
        Number.isInteger(guardado.month) &&
        guardado.month >= 1 &&
        guardado.month <= 12 &&
        (guardado.quincena === "Q1" || guardado.quincena === "Q2");
      const sigueAqui =
        valido && guardado.year === y && guardado.month === m && guardado.quincena === quincena;
      const dividida = esCuotaDivididaEnMesMcp(base, m, y);
      const info =
        frecuencia === "Quincenal"
          ? { quincena, dia: obtenerDiaPagoQuincenalEnMesMcp(base, y, m, quincena) }
          : obtenerQuincenaMensualPrestamoMcp(base, y, m);
      const inicio = String(base.fechaInicio || "").slice(0, 7);
      const antesDelInicio = Boolean(inicio) && `${y}-${String(m).padStart(2, "0")}` < inicio;
      if (
        !sigueAqui &&
        !antesDelInicio &&
        (dividida || info.quincena === quincena) &&
        cuotaDentroDeCalendarioPrestamoMcp(base, y, m, quincena)
      ) {
        const sinMover = { ...sinMonto, quincenaOverrides: sinClaveMcp(base.quincenaOverrides, origenKey) };
        agregarMovida({
          origenKey,
          destino: valido ? guardado : null,
          natural: resolver(sinMover, periodo).find((c) => c.origenKey === origenKey && !c.tieneOverride) || null,
          montoBase: Number(base.cuota) || 0,
          fechaBase: fechaYmdEnMesMcp(y, m, info.dia),
          campo: "quincenaOverrides",
          tipo: "quincena",
        });
      }
    }
  }

  // 3) Cuota de fecha específica movida a una fecha de otra quincena
  if (frecuencia === "Personalizado") {
    for (const fila of base.cuotasPersonalizadas || []) {
      const fechaDestino = fila?.fecha ? base.cuotasPersonalizadasOverrides[fila.fecha] : null;
      if (typeof fechaDestino !== "string" || !fechaDestino) continue;
      const periodoDe = (fecha) => {
        const [fy, fm, fd] = String(fecha).split("-").map(Number);
        return fy && fm >= 1 && fm <= 12 ? { year: fy, month: fm, quincena: fd && fd <= 15 ? "Q1" : "Q2", fecha } : null;
      };
      const origen = periodoDe(fila.fecha);
      if (!origen || compararPeriodosQuincenaMcp(origen, periodo) !== 0) continue;
      const destino = periodoDe(fechaDestino);
      if (destino && compararPeriodosQuincenaMcp(destino, periodo) === 0) continue;
      const sinMover = {
        ...sinMonto,
        cuotasPersonalizadasOverrides: sinClaveMcp(base.cuotasPersonalizadasOverrides, fila.fecha),
      };
      agregarMovida({
        origenKey: fila.fecha,
        destino,
        natural: resolver(sinMover, periodo).find((c) => c.origenKey === fila.fecha) || null,
        montoBase: Number(fila.monto) || 0,
        fechaBase: fila.fecha,
        campo: "cuotasPersonalizadasOverrides",
        tipo: "personalizada",
      });
    }
  }

  return ocultas;
}

// Mismo título que muestra la app (src/lib/endeudamiento.js → tituloPrestamo)
function tituloPrestamoMcp(p) {
  if (!esMicrocreditoPrestamoMcp(p) && p.numero) {
    return `Préstamo ${p.numero}${p.entidadName ? ` · ${p.entidadName}` : ""}`;
  }
  const concepto = String(p.concepto || "").trim();
  const acreedor = String(p.acreedor || p.entidadName || "").trim();
  const extra = concepto && acreedor && concepto.toLowerCase() !== acreedor.toLowerCase() ? ` · ${acreedor}` : "";
  return `Microcrédito · ${concepto || acreedor || "Microcrédito"}${extra}`;
}

function construirCuotasOcultasChecklistMcp(prestamos, movimientos, checkItems, periodo, diasCobro, periodoHoy) {
  const ocultas = [];
  for (const p of prestamos || []) {
    if (!p) continue;
    const cuotas = resolverCuotasOcultasPrestamoEnPeriodoMcp(p, {
      year: periodo.year,
      month: periodo.month,
      quincena: periodo.quincena,
      movimientos,
      diasCobro,
      periodoHoy,
      checkItems,
      nombres: [tituloPrestamoMcp(p)],
    });
    for (const { restaurar, ...cuota } of cuotas) {
      ocultas.push({
        prestamoId: p.id,
        prestamoNumero: p.numero || null,
        nombre: tituloPrestamoMcp(p),
        ...cuota,
      });
    }
  }
  return ocultas;
}

// Calcula, sin escribir nada, el cambio para mover una sola cuota de fecha.
// Usa el mismo dato que "Mover a otra quincena" en la app (quincenaOverrides o
// cuotasPersonalizadasOverrides) y simula el resultado antes de aceptarlo.
// checklists: { [periodoKey]: items }
function planearMoverCuotaPrestamoMcp({
  prestamo,
  movimientos = [],
  checklists = {},
  fechaActual,
  nuevaFecha,
  hoyStr,
  diasCobro = [15, 30],
  periodoHoy = null,
}) {
  if (!esFechaReal(fechaActual)) throw new Error("'fechaActual' debe ser una fecha real en formato YYYY-MM-DD.");
  if (!esFechaReal(nuevaFecha)) throw new Error("'nuevaFecha' debe ser una fecha real en formato YYYY-MM-DD.");
  if (fechaActual === nuevaFecha) throw new Error("La cuota ya está en esa fecha.");
  if (nuevaFecha < hoyStr) throw new Error("La 'nuevaFecha' no puede ser anterior a hoy.");
  if (esMicrocreditoPrestamoMcp(prestamo) || prestamo.frecuenciaCuota === "Fecha límite") {
    throw new Error("Ese préstamo es de pago único. Para cambiar su fecha usa editar_prestamo con 'fechaLimite'.");
  }
  if (prestamo.estado !== "Activo" && prestamo.estado !== "En mora") {
    throw new Error("Ese préstamo no está activo.");
  }

  const cuotasDe = (p, year, month, quincena) => {
    const periodo = { year, month, quincena, periodoKey: `${year}-${month}-${quincena}` };
    const cuotas = resolverCuotasPrestamoEnPeriodoMcp(p, { year, month, quincena, movimientos, diasCobro, periodoHoy });
    const rubros = construirRubrosPrestamosChecklistMcp(
      [p], movimientos, checklists[periodo.periodoKey] || {}, periodo, diasCobro, periodoHoy
    );
    return cuotas.map((c) => ({ ...c, rubro: rubros.find((x) => x.itemKey === c.key) || null }));
  };

  const [ay, am] = fechaActual.split("-").map(Number);
  const delMes = [...cuotasDe(prestamo, ay, am, "Q1"), ...cuotasDe(prestamo, ay, am, "Q2")];
  const candidatas = delMes.filter((c) => c.fechaCuota === fechaActual);
  if (candidatas.length === 0) {
    const fechas = delMes.map((c) => c.fechaCuota).filter(Boolean);
    throw new Error(
      `No hay una cuota de este préstamo con fecha ${fechaActual}.` +
        (fechas.length ? ` En ese mes tiene: ${fechas.join(", ")}.` : " En ese mes no tiene cuotas con fecha.")
    );
  }
  if (candidatas.length > 1) {
    throw new Error("Hay más de una cuota con esa fecha. Muévela desde el checklist de la app para elegir cuál.");
  }
  const cuota = candidatas[0];
  if (cuota.esCuotaDividida) {
    throw new Error("Esa cuota está dividida en dos quincenas. Muévela desde el checklist de la app.");
  }
  if (!cuota.origenKey) throw new Error("Esa cuota no se puede mover desde aquí.");
  if (!cuota.rubro) throw new Error("Esa cuota está quitada del checklist. Restáurala en la app antes de moverla.");
  if (cuota.rubro.pagado || Number(cuota.rubro.montoPagado) > 0) {
    throw new Error("Esa cuota ya tiene un pago registrado; no se movió.");
  }

  const [ny, nm, nd] = nuevaFecha.split("-").map(Number);
  const quincena = nd <= 15 ? "Q1" : "Q2";
  const campo = cuota.cuotaPersonalizada ? "cuotasPersonalizadasOverrides" : "quincenaOverrides";
  const valor = cuota.cuotaPersonalizada ? nuevaFecha : { year: ny, month: nm, quincena, fecha: nuevaFecha };

  const simulado = { ...prestamo, [campo]: { ...(prestamo[campo] || {}), [cuota.origenKey]: valor } };
  const movida = cuotasDe(simulado, ny, nm, quincena).find(
    (c) => c.origenKey === cuota.origenKey && c.fechaCuota === nuevaFecha
  );
  if (!movida?.rubro || movida.rubro.pagado || Number(movida.rubro.montoPagado) > 0 || movida.monto !== cuota.monto) {
    throw new Error(
      "No se movió: en la quincena de destino la cuota quedaría oculta, con otro monto o marcada con un pago que no es suyo. Revísala en el checklist de la app."
    );
  }

  return {
    campo,
    origenKey: cuota.origenKey,
    valor,
    monto: cuota.monto,
    periodoDestino: `${ny}-${nm}-${quincena}`,
    itemKeyDestino: movida.key,
  };
}

function construirRubrosPrestamosChecklistMcp(prestamos, movimientos, checkItems, periodo, diasCobro, periodoHoy) {
  const rubros = [];
  for (const p of prestamos || []) {
    if (!p || esMicrocreditoPrestamoMcp(p)) continue;
    if (p.cerradoSinPago === true) continue;

    const nombrePrestamo = p.concepto || (p.numero ? `Préstamo ${p.numero}${p.entidadName ? ` · ${p.entidadName}` : ""}` : p.entidadName || "Préstamo");
    const esActivo = p.estado === "Activo" || p.estado === "En mora";

    const cuotasProgramadas = esActivo
      ? resolverCuotasPrestamoEnPeriodoMcp(p, {
          year: periodo.year,
          month: periodo.month,
          quincena: periodo.quincena,
          movimientos,
          diasCobro,
          periodoHoy,
        }).filter(
          (c) =>
            Number(c.monto) > 0 &&
            checkItems?.[c.key]?.eliminado !== true &&
            checkItems?.[tituloPrestamoMcp(p)]?.eliminado !== true
        )
      : [];

    const { porCuotaKey, pagosSinCuota } = asignarPagosACuotasEnPeriodoMcp(
      p,
      cuotasProgramadas,
      movimientos,
      checkItems,
      periodo,
      diasCobro
    );

    // 1) Emitir cada cuota programada de forma independiente (nunca un pago oculta ni marca otra cuota)
    for (const c of cuotasProgramadas) {
      const saved = checkItems?.[c.key] || {};
      const slot = porCuotaKey[c.key] || {
        movimientos: [],
        montoPagado: 0,
        montoCuota: round2Mcp(c.monto),
        montoFaltante: round2Mcp(c.monto),
        estadoPago: "pendiente",
        esPagoParcial: false,
        ultimaFecha: null,
        ultimoMetodo: null,
      };
      const montoFinal = slot.montoCuota;
      if (!(montoFinal > 0) && slot.montoPagado <= 0) continue;

      const pagadoReal = slot.estadoPago === "pagado";
      const esParcial = slot.esPagoParcial;
      rubros.push({
        itemKey: c.key,
        tipo: "prestamo",
        prestamoId: p.id,
        prestamoNumero: p.numero || null,
        nombre: nombrePrestamo,
        frecuenciaCuota: p.frecuenciaCuota || "Mensual",
        montoPresupuestado: montoFinal,
        pagado: pagadoReal,
        esPagoParcial: esParcial,
        estadoPagoCuota: slot.estadoPago,
        montoPagado: slot.montoPagado,
        montoFaltante: slot.montoFaltante,
        movimientoIds: slot.movimientos.map((mv) => mv.id).filter(Boolean),
        metodoPago: slot.ultimoMetodo || saved.metodoPago || p.metodoPago || null,
        fechaCuota: slot.ultimaFecha || c.fechaCuota || null,
        diaSinRegistrar: Boolean(c.diaSinRegistrar),
        notaDiaPago: c.notaDiaPago || null,
        esCuotaDividida: Boolean(c.esCuotaDividida),
        esCuotaQuincenal: Boolean(c.esCuotaQuincenal),
        tieneOverride: Boolean(c.tieneOverride),
      });
    }

    // 2) Pagos reales del periodo que no correspondieron a ninguna cuota programada (incluye préstamos ya saldados en la quincena real del pago)
    if (pagosSinCuota.length > 0) {
      const grupos = new Map();
      for (const mv of pagosSinCuota) {
        const origKey = mv.origenChecklist?.periodoKey === periodo.periodoKey && mv.origenChecklist?.itemKey
          ? mv.origenChecklist.itemKey
          : p.frecuenciaCuota === "Quincenal"
            ? `prestamo-${p.id}-${periodo.quincena}`
            : `prestamo-${p.id}`;
        if (checkItems?.[origKey]?.eliminado === true) continue;
        if (!grupos.has(origKey)) grupos.set(origKey, []);
        grupos.get(origKey).push(mv);
      }

      for (const [loanKey, lista] of grupos.entries()) {
        const montoSum = round2Mcp(lista.reduce((s, mv) => s + (Number(mv.amount ?? mv.monto) || 0), 0));
        if (!(montoSum > 0)) continue;
        let ultimaFecha = null;
        let ultimoMetodo = null;
        for (const mv of lista) {
          const fm = String(mv.date || mv.fecha || "").slice(0, 10) || null;
          if (fm && (!ultimaFecha || fm >= ultimaFecha)) {
            ultimaFecha = fm;
            if (mv.metodoPago) ultimoMetodo = mv.metodoPago;
          }
        }
        rubros.push({
          itemKey: loanKey,
          tipo: "prestamo",
          prestamoId: p.id,
          prestamoNumero: p.numero || null,
          nombre: nombrePrestamo,
          frecuenciaCuota: p.frecuenciaCuota || "Mensual",
          montoPresupuestado: montoSum,
          pagado: true,
          esPagoParcial: false,
          estadoPagoCuota: "pagado",
          montoPagado: montoSum,
          montoFaltante: 0,
          movimientoIds: lista.map((mv) => mv.id).filter(Boolean),
          metodoPago: ultimoMetodo || p.metodoPago || null,
          fechaCuota: ultimaFecha,
          diaSinRegistrar: false,
          notaDiaPago: null,
          esCuotaDividida: false,
          esCuotaQuincenal: p.frecuenciaCuota === "Quincenal",
          tieneOverride: loanKey.includes("-mov-"),
        });
      }
    }
  }
  return rubros;
}

function auditarPrestamosYCuotasMcp({ prestamos = [], movimientos = [], checklistsPorPeriodo = {}, diasCobro = [15, 30], periodoHoy = null } = {}) {
  const prestamosById = new Map();
  for (const p of prestamos || []) {
    if (p?.id) prestamosById.set(p.id, p);
  }

  const prestamosPagadosSinCobertura = [];
  const prestamosCerradosSinPago = [];
  const diagnosticoPrestamosActivos = [];

  for (const p of prestamos || []) {
    if (!p) continue;
    const nombre = p.concepto || (p.numero ? `${p.numero}${p.entidadName ? ` · ${p.entidadName}` : ""}` : p.entidadName || p.id);

    if (p.estado === "Pagado") {
      const cov = evaluarCoberturaPagosPrestamoMcp(p, movimientos);
      if (p.cerradoSinPago === true) {
        prestamosCerradosSinPago.push({
          id: p.id,
          numero: p.numero || null,
          entidad: p.entidadName || p.acreedor || null,
          nombre,
          motivoCierreSinPago: p.motivoCierreSinPago || "",
          cerradoSinPagoEn: p.cerradoSinPagoEn || null,
          totalPagadoReal: cov.totalPagado,
        });
        continue;
      }
      if (!cov.cubierto) {
        prestamosPagadosSinCobertura.push({
          id: p.id,
          numero: p.numero || null,
          entidad: p.entidadName || p.acreedor || null,
          nombre,
          esMicrocredito: esMicrocreditoPrestamoMcp(p),
          totalAdeudado: cov.totalAdeudado,
          totalPagado: cov.totalPagado,
          faltante: cov.faltante,
          faltanDatos: cov.faltanDatos,
          fuenteCalculo: cov.fuente,
          cantidadPagos: cov.cantidadPagos,
          fechaUltimoPagoReal: cov.ultimoPagoFecha,
          fechaSaldadoGuardada: p.fechaSaldado ? String(p.fechaSaldado).slice(0, 10) : null,
          estadoManual: Boolean(p.estadoManual || p.marcadoPagadoManual),
          motivo: cov.mensajeFaltante,
        });
      }
      continue;
    }

    if ((p.estado === "Activo" || p.estado === "En mora") && !esMicrocreditoPrestamoMcp(p)) {
      const eliminadosEnChecklist = [];
      for (const [pKey, docData] of Object.entries(checklistsPorPeriodo || {})) {
        const items = docData?.items || docData || {};
        for (const [iKey, val] of Object.entries(items)) {
          if ((iKey === `prestamo-${p.id}` || iKey.startsWith(`prestamo-${p.id}-`)) && val?.eliminado === true) {
            eliminadosEnChecklist.push({ periodoKey: pKey, itemKey: iKey });
          }
        }
      }
      const cuotasMesActual = periodoHoy
        ? {
            Q1: resolverCuotasPrestamoEnPeriodoMcp(p, {
              year: periodoHoy.year,
              month: periodoHoy.month,
              quincena: "Q1",
              movimientos,
              diasCobro,
              periodoHoy,
            }).map((c) => ({ key: c.key, monto: c.monto, fechaCuota: c.fechaCuota, tieneOverride: c.tieneOverride })),
            Q2: resolverCuotasPrestamoEnPeriodoMcp(p, {
              year: periodoHoy.year,
              month: periodoHoy.month,
              quincena: "Q2",
              movimientos,
              diasCobro,
              periodoHoy,
            }).map((c) => ({ key: c.key, monto: c.monto, fechaCuota: c.fechaCuota, tieneOverride: c.tieneOverride })),
          }
        : null;
      const overridesQ = p.quincenaOverrides && Object.keys(p.quincenaOverrides).length > 0 ? p.quincenaOverrides : null;
      const overridesP = p.presupuestoOverrides && Object.keys(p.presupuestoOverrides).length > 0 ? p.presupuestoOverrides : null;
      if (overridesQ || overridesP || eliminadosEnChecklist.length > 0 || !obtenerDiasPagoPrestamoMcp(p).length) {
        diagnosticoPrestamosActivos.push({
          id: p.id,
          numero: p.numero || null,
          nombre,
          frecuenciaCuota: p.frecuenciaCuota || "Mensual",
          diasPago: obtenerDiasPagoPrestamoMcp(p),
          fechaPrimerPago: p.fechaPrimerPago || null,
          quincenaOverrides: overridesQ,
          presupuestoOverrides: overridesP,
          eliminadosEnChecklist,
          cuotasMesActual,
        });
      }
    }
  }

  const pagosSinEnlazar = [];
  const enlacesPorMovimiento = new Map();
  const movsByKeyPeriodo = new Map();
  const movById = new Map();

  for (const m of movimientos || []) {
    if (!esMovimientoPagoPrestamoMcp(m)) continue;
    if (m.id) movById.set(m.id, m);

    const orig = m.origenChecklist;
    const tieneEnlace = Boolean(orig && typeof orig.periodoKey === "string" && orig.periodoKey && typeof orig.itemKey === "string" && orig.itemKey);

    if (!tieneEnlace) {
      if (m.esAbonoCapital !== true) {
        const p = m.prestamoId ? prestamosById.get(m.prestamoId) : null;
        pagosSinEnlazar.push({
          movimientoId: m.id || null,
          prestamoId: m.prestamoId || null,
          prestamoNumero: m.prestamoNumero || p?.numero || null,
          entidad: m.entidadName || p?.entidadName || null,
          fecha: String(m.date || m.fecha || "").slice(0, 10) || null,
          monto: round2Mcp(Number(m.amount ?? m.monto) || 0),
          descripcion: m.description || m.descripcion || "",
        });
      }
    } else {
      const refKey = `${orig.periodoKey}::${orig.itemKey}`;
      if (!movsByKeyPeriodo.has(refKey)) movsByKeyPeriodo.set(refKey, []);
      movsByKeyPeriodo.get(refKey).push(m);
      if (m.id) {
        if (!enlacesPorMovimiento.has(m.id)) enlacesPorMovimiento.set(m.id, new Set());
        enlacesPorMovimiento.get(m.id).add(refKey);
      }
    }
  }

  const cuotasMarcadasSinMovimiento = [];
  for (const [periodoKey, docData] of Object.entries(checklistsPorPeriodo || {})) {
    const items = docData?.items || docData || {};
    if (!items || typeof items !== "object") continue;

    for (const [itemKey, val] of Object.entries(items)) {
      if (!itemKey || !itemKey.startsWith("prestamo-")) continue;
      if (!val || val.eliminado === true) continue;

      const idsGuardados = new Set();
      if (typeof val.movimientoId === "string" && val.movimientoId) idsGuardados.add(val.movimientoId);
      if (Array.isArray(val.movimientoIds)) {
        for (const mid of val.movimientoIds) {
          if (typeof mid === "string" && mid) idsGuardados.add(mid);
        }
      }
      for (const mid of idsGuardados) {
        if (!enlacesPorMovimiento.has(mid)) enlacesPorMovimiento.set(mid, new Set());
        enlacesPorMovimiento.get(mid).add(`${periodoKey}::${itemKey}`);
      }

      if (val.pagado !== true) continue;

      const refKey = `${periodoKey}::${itemKey}`;
      const movsEnlazados = [...(movsByKeyPeriodo.get(refKey) || [])];
      for (const mid of idsGuardados) {
        const m = movById.get(mid);
        if (m && !movsEnlazados.some((x) => x.id === m.id)) {
          movsEnlazados.push(m);
        }
      }

      const montoEnlazado = round2Mcp(movsEnlazados.reduce((s, m) => s + (Number(m.amount ?? m.monto) || 0), 0));
      const pMatch = (prestamos || []).find((p) => itemKey === `prestamo-${p.id}` || itemKey.startsWith(`prestamo-${p.id}-`));
      const montoEsperado = round2Mcp(
        Number(val.montoCuota) > 0
          ? Number(val.montoCuota)
          : Number(val.montoPagado) > 0
            ? Number(val.montoPagado)
            : Number(pMatch?.cuota) || 0
      );

      if (movsEnlazados.length === 0 || (montoEsperado > 0 && montoEnlazado < montoEsperado - 0.01)) {
        cuotasMarcadasSinMovimiento.push({
          periodoKey,
          itemKey,
          prestamoId: pMatch?.id || null,
          prestamoNumero: pMatch?.numero || null,
          nombre: val.nombre || pMatch?.concepto || pMatch?.numero || itemKey,
          montoMarcado: montoEsperado,
          montoMovimientoEnlazado: montoEnlazado,
          faltante: montoEsperado > 0 ? round2Mcp(Math.max(montoEsperado - montoEnlazado, 0)) : null,
          cantidadMovimientosEnlazados: movsEnlazados.length,
          motivo:
            movsEnlazados.length === 0
              ? "Cuota marcada como pagada en el checklist sin ningún movimiento de pago enlazado."
              : `El movimiento enlazado (${montoEnlazado.toFixed(2)}) no cubre el monto marcado (${montoEsperado.toFixed(2)}).`,
        });
      }
    }
  }

  const pagosEnlazadosAMasDeUnaCuota = [];
  for (const [movId, refsSet] of enlacesPorMovimiento.entries()) {
    if (refsSet.size > 1) {
      const m = movById.get(movId) || null;
      const p = m?.prestamoId ? prestamosById.get(m.prestamoId) : null;
      pagosEnlazadosAMasDeUnaCuota.push({
        movimientoId: movId,
        prestamoId: m?.prestamoId || null,
        prestamoNumero: m?.prestamoNumero || p?.numero || null,
        fecha: m ? String(m.date || m.fecha || "").slice(0, 10) : null,
        monto: m ? round2Mcp(Number(m.amount ?? m.monto) || 0) : null,
        descripcion: m?.description || m?.descripcion || "",
        cuotasEnlazadas: [...refsSet].map((r) => {
          const [periodoKey, itemKey] = r.split("::");
          return { periodoKey, itemKey };
        }),
      });
    }
  }

  return {
    soloLectura: true,
    resumen: {
      prestamosPagadosSinCobertura: prestamosPagadosSinCobertura.length,
      prestamosCerradosSinPago: prestamosCerradosSinPago.length,
      cuotasMarcadasSinMovimiento: cuotasMarcadasSinMovimiento.length,
      pagosSinEnlazar: pagosSinEnlazar.length,
      pagosEnlazadosAMasDeUnaCuota: pagosEnlazadosAMasDeUnaCuota.length,
    },
    prestamosPagadosSinCobertura,
    prestamosCerradosSinPago,
    cuotasMarcadasSinMovimiento,
    pagosSinEnlazar,
    pagosEnlazadosAMasDeUnaCuota,
    diagnosticoPrestamosActivos,
  };
}

function calcularCuotasPrestamoMcp(p, pagos) {
  const tipo = deducirTipoPrestamoMcp(p);
  const cuotasPagadas = Array.isArray(pagos) ? pagos.length : 0;
  if (tipo === "pago_unico") {
    return {
      cuotasPagadas,
      totalCuotas: null,
      cuotasRestantes: p?.estado === "Pagado" ? 0 : null,
    };
  }

  let totalCuotas = null;
  if (p?.cantidadCuotas != null && Number(p.cantidadCuotas) > 0) {
    totalCuotas = Math.round(Number(p.cantidadCuotas));
  } else if (
    p?.frecuenciaCuota === "Personalizado" &&
    Array.isArray(p.cuotasPersonalizadas) &&
    p.cuotasPersonalizadas.length > 0
  ) {
    totalCuotas = p.cuotasPersonalizadas.length;
  } else if (p?.plazo != null && Number(p.plazo) > 0) {
    const plazoNum = Number(p.plazo);
    const unidad = p.plazoUnidad || "meses";
    if (p.frecuenciaCuota === "Quincenal") {
      if (unidad === "quincenas") totalCuotas = Math.round(plazoNum);
      else if (unidad === "meses") totalCuotas = Math.round(plazoNum * 2);
      else if (unidad === "años") totalCuotas = Math.round(plazoNum * 24);
    } else if (!p.frecuenciaCuota || p.frecuenciaCuota === "Mensual") {
      if (unidad === "años") totalCuotas = Math.round(plazoNum * 12);
      else if (unidad === "meses") totalCuotas = Math.round(plazoNum);
    }
  }

  const cuotasRestantes =
    p?.estado === "Pagado" ? 0 : totalCuotas != null ? Math.max(0, totalCuotas - cuotasPagadas) : null;

  return { cuotasPagadas, totalCuotas, cuotasRestantes };
}

function calcularProximaFechaPagoPrestamoMcp(p, hoy, permitirFallbackFechaInicio = false) {
  if (p?.estado === "Pagado") {
    return { fecha: null, diasRestantes: null, esEstimada: false, nota: "Préstamo saldado" };
  }

  const tipo = deducirTipoPrestamoMcp(p);
  if (tipo === "pago_unico") {
    if (p?.fechaLimite && isValidYmd(p.fechaLimite)) {
      return {
        fecha: p.fechaLimite,
        diasRestantes: diffDiasYmdMcp(hoy.fechaStr, p.fechaLimite),
        esEstimada: false,
        nota: null,
      };
    }
    return { fecha: null, diasRestantes: null, esEstimada: false, nota: SIN_REGISTRAR };
  }

  if (p?.frecuenciaCuota === "Personalizado") {
    const list = Array.isArray(p.cuotasPersonalizadas) ? p.cuotasPersonalizadas : [];
    const candidatas = list
      .filter((c) => c && !c.pagada && isValidYmd(c.fecha) && c.fecha >= hoy.fechaStr)
      .map((c) => c.fecha)
      .sort();
    if (candidatas.length > 0) {
      return {
        fecha: candidatas[0],
        diasRestantes: diffDiasYmdMcp(hoy.fechaStr, candidatas[0]),
        esEstimada: false,
        nota: null,
      };
    }
    return { fecha: null, diasRestantes: null, esEstimada: false, nota: SIN_REGISTRAR };
  }

  const primerPago = obtenerPrimerPagoPrestamoMcp(p);
  if (primerPago && primerPago.fecha >= hoy.fechaStr) {
    return {
      fecha: primerPago.fecha,
      diasRestantes: diffDiasYmdMcp(hoy.fechaStr, primerPago.fecha),
      esEstimada: false,
      nota: null,
    };
  }

  const diasRegistrados = Array.isArray(p?.diasPago)
    ? p.diasPago.map((d) => parseInt(d, 10)).filter((d) => Number.isInteger(d) && d >= 1 && d <= 31)
    : [];
  const diasUsar =
    diasRegistrados.length > 0
      ? diasRegistrados
      : p?.diaPago && Number.isInteger(parseInt(p.diaPago, 10)) && parseInt(p.diaPago, 10) >= 1 && parseInt(p.diaPago, 10) <= 31
        ? [parseInt(p.diaPago, 10)]
        : [];

  if (diasUsar.length > 0) {
    const nextMonth = hoy.month === 12 ? 1 : hoy.month + 1;
    const nextYear = hoy.month === 12 ? hoy.year + 1 : hoy.year;
    const candidatos = [];
    for (const d of diasUsar) {
      const fActual = ajustarDiaAlMesMcp(hoy.year, hoy.month, d);
      const fSig = ajustarDiaAlMesMcp(nextYear, nextMonth, d);
      if (fActual && fActual >= hoy.fechaStr) candidatos.push(fActual);
      if (fSig && fSig >= hoy.fechaStr) candidatos.push(fSig);
    }
    candidatos.sort();
    if (candidatos.length > 0) {
      return {
        fecha: candidatos[0],
        diasRestantes: diffDiasYmdMcp(hoy.fechaStr, candidatos[0]),
        esEstimada: false,
        nota: null,
      };
    }
  }

  if (
    permitirFallbackFechaInicio &&
    (!p?.frecuenciaCuota || p.frecuenciaCuota === "Mensual") &&
    typeof p?.fechaInicio === "string" &&
    isValidYmd(p.fechaInicio)
  ) {
    const diaInicio = parseInt(p.fechaInicio.split("-")[2], 10);
    if (Number.isInteger(diaInicio) && diaInicio >= 1 && diaInicio <= 31) {
      const nextMonth = hoy.month === 12 ? 1 : hoy.month + 1;
      const nextYear = hoy.month === 12 ? hoy.year + 1 : hoy.year;
      const fActual = ajustarDiaAlMesMcp(hoy.year, hoy.month, diaInicio);
      const fSig = ajustarDiaAlMesMcp(nextYear, nextMonth, diaInicio);
      const best = fActual && fActual >= hoy.fechaStr ? fActual : fSig;
      if (best) {
        return {
          fecha: best,
          diasRestantes: diffDiasYmdMcp(hoy.fechaStr, best),
          esEstimada: true,
          nota: "fecha estimada",
        };
      }
    }
  }

  return { fecha: null, diasRestantes: null, esEstimada: false, nota: SIN_REGISTRAR };
}

function obtenerDatosFaltantesPrestamoMcp(p) {
  const faltantes = [];
  const tipo = deducirTipoPrestamoMcp(p);

  if (!p?.entidadName || !String(p.entidadName).trim()) faltantes.push("entidad");
  if (p?.montoAprobado == null || !(Number(p.montoAprobado) > 0)) faltantes.push("montoOriginal");
  if (!p?.fechaInicio) faltantes.push("fechaInicio");
  if (p?.saldoActual == null) faltantes.push("saldoPendiente");
  if (p?.saldoActual != null && !p?.fechaSaldo) faltantes.push("fechaSaldo");
  if (p?.tasaInteres == null) {
    faltantes.push("tasaInteres");
  } else if (p.tasaPeriodo !== "mensual" && p.tasaPeriodo !== "anual") {
    faltantes.push("tasaPeriodo");
  }

  if (tipo === "pago_unico") {
    if (!p?.fechaLimite) faltantes.push("fechaLimite");
    if (p?.montoAPagar == null || !(Number(p.montoAPagar) > 0)) faltantes.push("montoAPagar");
  } else {
    if (!p?.frecuenciaCuota) faltantes.push("frecuenciaCuota");
    if (p?.frecuenciaCuota === "Mensual" || !p?.frecuenciaCuota) {
      if (p?.cuota == null || !(Number(p.cuota) > 0)) faltantes.push("cuota");
      if (!Array.isArray(p?.diasPago) || p.diasPago.length !== 1) faltantes.push("diasPago");
      if (p?.cantidadCuotas == null && !(Number(p?.plazo) > 0)) faltantes.push("cantidadCuotas");
    } else if (p?.frecuenciaCuota === "Quincenal") {
      if (p?.cuota == null || !(Number(p.cuota) > 0)) faltantes.push("cuota");
      if (!Array.isArray(p?.diasPago) || p.diasPago.length !== 2) faltantes.push("diasPago");
      if (p?.cantidadCuotas == null && !(Number(p?.plazo) > 0)) faltantes.push("cantidadCuotas");
    } else if (p?.frecuenciaCuota === "Personalizado") {
      if (!Array.isArray(p?.cuotasPersonalizadas) || p.cuotasPersonalizadas.length === 0) {
        faltantes.push("cuotasPersonalizadas");
      }
    }
  }

  return faltantes;
}

function formatearPrestamoMcp(p, movimientos, hoy) {
  const { pagos, totalPagado: totalPagadoReal } = obtenerPagosDePrestamoMcp(p, movimientos);
  const cerradoSinPago = p?.cerradoSinPago === true;
  const totalPagado = cerradoSinPago ? 0 : totalPagadoReal;
  const saldoEval = evaluarSaldoPrestamoMcp(p, totalPagado);
  const cuotasInfo = calcularCuotasPrestamoMcp(p, cerradoSinPago ? [] : pagos);
  const proxima = calcularProximaFechaPagoPrestamoMcp(p, hoy, false);
  const tipo = deducirTipoPrestamoMcp(p);
  const datosFaltantes = obtenerDatosFaltantesPrestamoMcp(p);
  const fechaSaldadoReal = p?.estado === "Pagado" ? obtenerFechaSaldadoRealMcp(p, movimientos) : null;

  const cuotaNum = p?.cuota != null && Number(p.cuota) > 0 ? round2Mcp(Number(p.cuota)) : null;
  let cuotaMensualEquivalente = null;
  if (tipo === "cuotas" && cuotaNum != null) {
    if (p.frecuenciaCuota === "Quincenal") cuotaMensualEquivalente = round2Mcp(cuotaNum * 2);
    else if (!p.frecuenciaCuota || p.frecuenciaCuota === "Mensual") cuotaMensualEquivalente = cuotaNum;
  }

  const diasRegistrados =
    Array.isArray(p?.diasPago) && p.diasPago.length > 0 ? p.diasPago.map((d) => parseInt(d, 10)).filter(Boolean) : null;

  return {
    id: p.id,
    numero: p.numero || SIN_REGISTRAR,
    concepto: p.concepto || SIN_REGISTRAR,
    entidad: p.entidadName || SIN_REGISTRAR,
    esMicrocredito: Boolean(p.esMicrocredito),
    esRevolvente: Boolean(p.esRevolvente),
    estado: p.estado === "Pagado" ? "saldado" : "activo",
    estadoApp: p.estado || "Activo",
    estadoManual: Boolean(p.estadoManual || p.marcadoPagadoManual),
    cerradoSinPago,
    motivoCierreSinPago: cerradoSinPago ? p.motivoCierreSinPago || null : null,
    fechaSaldado: fechaSaldadoReal,
    tipo,
    montoOriginal: p.montoAprobado != null && Number(p.montoAprobado) > 0 ? round2Mcp(Number(p.montoAprobado)) : SIN_REGISTRAR,
    fechaInicio: p.fechaInicio || SIN_REGISTRAR,
    fechaPrimerPago: tipo === "pago_unico" ? null : p.fechaPrimerPago || SIN_REGISTRAR,
    saldoPendiente: saldoEval.saldo != null ? saldoEval.saldo : SIN_REGISTRAR,
    fechaSaldo: p.fechaSaldo || SIN_REGISTRAR,
    origenSaldo: saldoEval.origen,
    saldoEsEstimado: saldoEval.estimado,
    detalleCalculoSaldo: saldoEval.explicacion,
    tasaInteres: p.tasaInteres != null ? Number(p.tasaInteres) : SIN_REGISTRAR,
    tasaPeriodo: p.tasaPeriodo === "mensual" || p.tasaPeriodo === "anual" ? p.tasaPeriodo : SIN_REGISTRAR,
    frecuenciaCuota: p.frecuenciaCuota || SIN_REGISTRAR,
    cuota: tipo === "pago_unico" ? SIN_REGISTRAR : cuotaNum != null ? cuotaNum : SIN_REGISTRAR,
    cuotaMensualEquivalente: tipo === "pago_unico" ? null : cuotaMensualEquivalente,
    diasPago: tipo === "pago_unico" ? SIN_REGISTRAR : diasRegistrados || SIN_REGISTRAR,
    cantidadCuotas: tipo === "pago_unico" ? SIN_REGISTRAR : cuotasInfo.totalCuotas != null ? cuotasInfo.totalCuotas : SIN_REGISTRAR,
    fechaLimite: tipo === "pago_unico" ? p.fechaLimite || SIN_REGISTRAR : null,
    montoAPagar:
      tipo === "pago_unico"
        ? p.montoAPagar != null && Number(p.montoAPagar) > 0
          ? round2Mcp(Number(p.montoAPagar))
          : SIN_REGISTRAR
        : null,
    cuotasPagadas: cuotasInfo.cuotasPagadas,
    cuotasRestantes: cuotasInfo.cuotasRestantes != null ? cuotasInfo.cuotasRestantes : SIN_REGISTRAR,
    totalPagado,
    proximaFechaPago: proxima.fecha || SIN_REGISTRAR,
    diasHastaProximoPago: proxima.diasRestantes,
    ultimosPagos: pagos.slice(0, 5).map((m) => ({
      id: m.id,
      fecha: m.date || m.fecha || null,
      monto: round2Mcp(Number(m.amount ?? m.monto) || 0),
      descripcion: m.description || m.descripcion || "",
      cuenta: m.cuentaName || m.paymentMethod || "",
    })),
    datosFaltantes,
    incompleto: datosFaltantes.length > 0,
  };
}

function buscarPrestamoPorIdOCodigo(prestamos, rawQuery) {
  const q = String(rawQuery || "").trim();
  if (!q) return null;
  const exactId = prestamos.find((p) => p.id === q);
  if (exactId) return exactId;
  const qNorm = normalizarTexto(q);
  const exactNumero = prestamos.find((p) => p.numero && normalizarTexto(p.numero) === qNorm);
  if (exactNumero) return exactNumero;
  const exactConcepto = prestamos.find((p) => p.concepto && normalizarTexto(p.concepto) === qNorm);
  if (exactConcepto) return exactConcepto;
  const partialMatches = prestamos.filter(
    (p) =>
      (p.concepto && normalizarTexto(p.concepto).includes(qNorm)) ||
      (p.entidadName && normalizarTexto(p.entidadName).includes(qNorm))
  );
  if (partialMatches.length === 1) return partialMatches[0];
  return null;
}

function createMcpHandlers({ db, FieldValue, bucket = null, imageDeps = {} }) {
  async function getAll(col) {
    const snap = await db.collection(col).get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async function executeTool(name, rawArgs, tokenData = null) {
    const args = rawArgs && typeof rawArgs === "object" ? rawArgs : {};
    const hoy = fechaActualRD();
    const subjectEmail = String(tokenData?.subject || ALLOWED_EMAIL).trim().toLowerCase();
    if (subjectEmail !== ALLOWED_EMAIL.toLowerCase()) {
      throw new Error("Acceso denegado: la sesión no pertenece al propietario autorizado.");
    }

    if (name === "obtener_resumen_financiero") {
      const [cuentas, tarjetas, movimientos, prestamos, contratos, membresias, planSnap, diasSnap] = await Promise.all([
        getAll("cuentas"),
        getAll("tarjetas"),
        getAll("movimientos"),
        getAll("prestamos"),
        getAll("contratos"),
        getAll("membresias"),
        db.collection("config").doc("planCombustible").get(),
        db.collection("config").doc("diasCobro").get(),
      ]);

      const movsMes = movimientos.filter((m) => String(m.date || "").startsWith(hoy.mesPrefix));
      const totalGastosMes = Math.round(
        movsMes.filter((m) => m.type === "Gasto" && !esPagoDeTarjeta(m)).reduce((a, m) => a + (Number(m.amount) || 0), 0) * 100
      ) / 100;
      const pagosTarjetaMes = sumarPagosTarjeta(movsMes);
      const totalIngresosMes = Math.round(
        movsMes.filter((m) => m.type === "Ingreso").reduce((a, m) => a + (Number(m.amount) || 0), 0) * 100
      ) / 100;

      const cuentasResumen = cuentas.map((c) => {
        const saldo = calcularSaldoCuenta(c, movimientos, prestamos);
        return {
          nombre: c.nombre || "Cuenta",
          entidad: c.entidadName || c.banco || c.tipo || "Banco",
          saldo,
          saldoFormateado: fmtRD(saldo),
        };
      });
      const totalLiquidez = Math.round(cuentasResumen.reduce((a, c) => a + c.saldo, 0) * 100) / 100;

      const planComb = planSnap.exists ? planSnap.data() : null;
      let combustible = { activo: false };
      if (planComb?.activo) {
        const catNom = String(planComb.categoriaNombre || "Combustible").toLowerCase();
        const movsComb = movsMes.filter((m) => {
          if (m.type !== "Gasto") return false;
          const cat = String(m.category || "").toLowerCase();
          return cat === catNom || /^(combustible|gasolina|gasoil|di[eé]sel)$/.test(cat);
        });
        const gastadoTrabajo = movsComb
          .filter((m) => m.combustibleTipo !== "extra")
          .reduce((a, m) => a + (Number(m.amount) || 0), 0);
        const gastadoExtra = movsComb
          .filter((m) => m.combustibleTipo === "extra")
          .reduce((a, m) => a + (Number(m.amount) || 0), 0);
        const presup = Number(planComb.presupuestoMensual) || 0;
        combustible = {
          activo: true,
          presupuestoMensual: presup,
          gastadoTrabajo: Math.round(gastadoTrabajo * 100) / 100,
          disponibleTrabajo: Math.round(Math.max(0, presup - gastadoTrabajo) * 100) / 100,
          gastadoExtra: Math.round(gastadoExtra * 100) / 100,
          cargasRegistradasMes: movsComb.length,
        };
      }

      const tarjetasActivas = tarjetas
        .filter((t) => t.estado !== "Cancelada")
        .map((t) => {
          const consumosMes = movsMes
            .filter((m) => m.type === "Gasto" && m.tarjetaId === t.id && !esPagoDeTarjeta(m) && m.monedaTarjeta !== "USD")
            .reduce((a, m) => a + (Number(m.amount) || 0), 0);
          return {
            nombre: t.alias || t.nombre || "Tarjeta",
            banco: t.entidadName || t.banco || "",
            diaCorte: t.fechaCorte || null,
            diaPago: t.fechaPago || null,
            consumosMes: Math.round(consumosMes * 100) / 100,
            limite: numeroTarjeta(t.limiteCredito),
          };
        });

      return {
        fechaReferenciaRD: hoy.fechaStr,
        mesActual: hoy.mesPrefix,
        moneda: "DOP (RD$)",
        diasCobro: diasSnap.exists && Array.isArray(diasSnap.data()?.dias) ? diasSnap.data().dias : [15, 30],
        resumenMes: {
          ingresos: totalIngresosMes,
          gastos: totalGastosMes,
          pagosTarjetaNoSumados: { pesos: pagosTarjetaMes.RD, dolares: pagosTarjetaMes.USD },
          balanceNeto: Math.round((totalIngresosMes - totalGastosMes) * 100) / 100,
          cantidadMovimientos: movsMes.length,
        },
        totalLiquidez,
        totalLiquidezFormateado: fmtRD(totalLiquidez),
        cuentas: cuentasResumen,
        tarjetasActivas,
        combustible,
        conteoObligacionesActivas: {
          prestamos: prestamos.filter((p) => p.estado === "Activo").length,
          contratosYServicios: contratos.filter((c) => c.estado !== "Cancelado" && c.activo !== false).length,
          membresias: membresias.filter((m) => m.estado !== "Cancelada" && m.activo !== false).length,
        },
      };
    }

    if (name === "consultar_cuentas_y_saldos") {
      const [cuentas, movimientos, prestamos] = await Promise.all([
        getAll("cuentas"),
        getAll("movimientos"),
        getAll("prestamos"),
      ]);
      const detalle = cuentas.map((c) => {
        const saldo = calcularSaldoCuenta(c, movimientos, prestamos);
        return {
          id: c.id,
          nombre: c.nombre || "Cuenta",
          entidad: c.entidadName || c.banco || "",
          tipo: c.tipo || "Bancaria",
          moneda: c.moneda || "DOP",
          saldo,
          saldoFormateado: fmtRD(saldo),
        };
      });
      const totalLiquidez = Math.round(detalle.reduce((a, c) => a + c.saldo, 0) * 100) / 100;
      return {
        fechaReferenciaRD: hoy.fechaStr,
        totalLiquidez,
        totalLiquidezFormateado: fmtRD(totalLiquidez),
        cuentas: detalle,
      };
    }

    if (name === "consultar_fuentes_ingreso") {
      const fuentes = await getAll("fuentesIngreso");
      return {
        fechaReferenciaRD: hoy.fechaStr,
        moneda: "DOP (RD$)",
        ...construirFuentesIngresoMcp(fuentes, {
          year: hoy.year,
          incluirInactivas: args.incluirInactivas === true,
        }),
      };
    }

    if (name === "consultar_contactos_entidades") {
      const [entidades, prestamos] = await Promise.all([getAll("entidades"), getAll("prestamos")]);
      return construirContactosEntidades(entidades, prestamos, {
        nombre: args.nombre,
        soloConTelefono: args.soloConTelefono === true,
      });
    }

    if (name === "consultar_tarjetas_credito") {
      const mesObjetivo = isValidYm(args.mes) ? args.mes : hoy.mesPrefix;
      const [tarjetas, movimientos] = await Promise.all([getAll("tarjetas"), getAll("movimientos")]);
      const movsMes = movimientos.filter((m) => String(m.date || "").startsWith(mesObjetivo));

      const lista = tarjetas
        .filter((t) => t.estado !== "Cancelada")
        .map((t) => {
          const consumos = movsMes.filter((m) => m.type === "Gasto" && m.tarjetaId === t.id && !esPagoDeTarjeta(m));
          const sumar = (enUSD) =>
            Math.round(
              consumos.filter((m) => (m.monedaTarjeta === "USD") === enUSD).reduce((a, m) => a + (Number(m.amount) || 0), 0) * 100
            ) / 100;
          const detalle = formatearTarjetaMcp(t, movimientos, hoy);
          const diasParaPago = diasHastaDiaMes(t.fechaPago, hoy);
          const diasParaCorte = diasHastaDiaMes(t.fechaCorte, hoy);
          return {
            ...detalle,
            banco: t.entidadName || t.banco || "",
            estado: t.estado || "Activa",
            diaCorte: t.fechaCorte || null,
            diasParaCorte,
            diaPago: t.fechaPago || null,
            diasParaPago,
            limite: detalle.pesos.limiteAprobado,
            saldoActualReportado: detalle.pesos.balanceALaFecha,
            pagoMinimo: detalle.pesos.pagoMinimo,
            consumosEnMes: sumar(false),
            consumosEnMesUSD: sumar(true),
            cantidadConsumosEnMes: consumos.length,
          };
        });

      return {
        fechaReferenciaRD: hoy.fechaStr,
        mesConsultado: mesObjetivo,
        tarjetas: lista,
      };
    }

    if (name === "consultar_plan_combustible") {
      const mesObjetivo = isValidYm(args.mes) ? args.mes : hoy.mesPrefix;
      const [planSnap, movimientos, tarjetas] = await Promise.all([
        db.collection("config").doc("planCombustible").get(),
        getAll("movimientos"),
        getAll("tarjetas"),
      ]);

      const plan = planSnap.exists ? planSnap.data() : null;
      if (!plan?.activo) {
        return { activo: false, mensaje: "El plan semanal de combustible no está activado actualmente." };
      }

      const catNom = String(plan.categoriaNombre || "Combustible").toLowerCase();
      const movsComb = movimientos
        .filter((m) => {
          if (m.type !== "Gasto") return false;
          if (!String(m.date || "").startsWith(mesObjetivo)) return false;
          const cat = String(m.category || "").toLowerCase();
          return cat === catNom || /^(combustible|gasolina|gasoil|di[eé]sel)$/.test(cat);
        })
        .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

      const cargasTrabajo = movsComb.filter((m) => m.combustibleTipo !== "extra");
      const cargasExtra = movsComb.filter((m) => m.combustibleTipo === "extra");
      const gastadoTrabajo = Math.round(cargasTrabajo.reduce((a, m) => a + (Number(m.amount) || 0), 0) * 100) / 100;
      const gastadoExtra = Math.round(cargasExtra.reduce((a, m) => a + (Number(m.amount) || 0), 0) * 100) / 100;
      const presup = Number(plan.presupuestoMensual) || 0;
      const cargasPorMes = Number(plan.cargasPorMes) || 4;
      const tarjeta = tarjetas.find((t) => t.id === plan.tarjetaId) || null;

      return {
        activo: true,
        fechaReferenciaRD: hoy.fechaStr,
        mesConsultado: mesObjetivo,
        presupuestoMensual: presup,
        cargasPorMes,
        montoSugeridoPorCarga: Math.round((presup / cargasPorMes) * 100) / 100,
        gastadoTrabajo,
        disponibleTrabajo: Math.round(Math.max(0, presup - gastadoTrabajo) * 100) / 100,
        porcentajeUsado: presup > 0 ? Math.round((gastadoTrabajo / presup) * 100) : 0,
        gastadoExtra,
        tarjetaVinculada: tarjeta ? tarjeta.alias || tarjeta.nombre : null,
        cargasDelMes: movsComb.map((m) => ({
          fecha: m.date,
          monto: Number(m.amount) || 0,
          tipoCombustible: m.combustibleTipo === "extra" ? "extra" : "trabajo",
          descripcion: m.description || "",
          metodoPago: m.metodoPago || "",
        })),
      };
    }

    if (name === "buscar_movimientos") {
      const desde = isValidYmd(args.desde) ? args.desde : null;
      const hasta = isValidYmd(args.hasta) ? args.hasta : null;
      const tipo = ["Gasto", "Ingreso", "Transferencia"].includes(args.tipo) ? args.tipo : null;
      const categoriaQ = typeof args.categoria === "string" ? args.categoria.trim().toLowerCase() : "";
      const metodoQ = typeof args.metodoPago === "string" ? args.metodoPago.trim().toLowerCase() : "";
      const textoQ = typeof args.texto === "string" ? args.texto.trim().toLowerCase() : "";
      const limite = Math.min(Math.max(parseInt(args.limite, 10) || 30, 1), 100);

      const movimientos = await getAll("movimientos");
      const filtrados = movimientos
        .filter((m) => {
          const fecha = String(m.date || "");
          if (desde && (!fecha || fecha < desde)) return false;
          if (hasta && (!fecha || fecha > hasta)) return false;
          if (tipo && m.type !== tipo) return false;
          if (categoriaQ && !String(m.category || "").toLowerCase().includes(categoriaQ)) return false;
          if (metodoQ && !String(m.metodoPago || "").toLowerCase().includes(metodoQ)) return false;
          if (textoQ) {
            const haystack = `${m.description || ""} ${m.merchant || ""} ${m.notes || ""} ${m.category || ""}`.toLowerCase();
            if (!haystack.includes(textoQ)) return false;
          }
          return true;
        })
        .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

      const totalMonto = Math.round(filtrados.reduce((a, m) => a + (Number(m.amount) || 0), 0) * 100) / 100;
      const porCategoria = {};
      for (const m of filtrados) {
        const c = m.category || "Sin categoría";
        porCategoria[c] = Math.round(((porCategoria[c] || 0) + (Number(m.amount) || 0)) * 100) / 100;
      }

      return {
        fechaReferenciaRD: hoy.fechaStr,
        filtrosAplicados: { desde, hasta, tipo, categoria: categoriaQ || null, metodoPago: metodoQ || null, texto: textoQ || null },
        totalCoincidencias: filtrados.length,
        totalMonto,
        totalMontoFormateado: fmtRD(totalMonto),
        resumenPorCategoria: porCategoria,
        movimientos: filtrados.slice(0, limite).map((m) => ({
          id: m.id,
          fecha: m.date || null,
          tipo: m.type || "Gasto",
          categoria: m.category || "General",
          monto: Number(m.amount) || 0,
          metodoPago: m.metodoPago || "",
          descripcion: m.description || m.merchant || "",
        })),
      };
    }

    if (name === "consultar_gastos_por_categoria") {
      const desde = isValidYmd(args.desde) ? args.desde : null;
      const hasta = isValidYmd(args.hasta) ? args.hasta : null;
      const mes = !desde && !hasta ? (isValidYm(args.mes) ? args.mes : hoy.mesPrefix) : null;

      const movimientos = await getAll("movimientos");
      // Los pagos de tarjeta van aparte: sus consumos ya cuentan en su categoría.
      const egresos = movimientos.filter((m) => {
        if (m.type !== "Gasto") return false;
        const fecha = String(m.date || "");
        if (mes) return fecha.startsWith(mes);
        if (desde && fecha < desde) return false;
        if (hasta && fecha > hasta) return false;
        return true;
      });

      const gastos = egresos.filter((m) => !esPagoDeTarjeta(m));
      const pagosTarjeta = sumarPagosTarjeta(egresos);

      const map = new Map();
      let total = 0;
      for (const m of gastos) {
        const cat = m.category || "Sin categoría";
        const monto = Number(m.amount) || 0;
        total += monto;
        const prev = map.get(cat) || { categoria: cat, total: 0, cantidad: 0 };
        prev.total += monto;
        prev.cantidad += 1;
        map.set(cat, prev);
      }

      const categorias = [...map.values()]
        .map((c) => ({
          categoria: c.categoria,
          total: Math.round(c.total * 100) / 100,
          porcentaje: total > 0 ? Math.round((c.total / total) * 1000) / 10 : 0,
          cantidad: c.cantidad,
        }))
        .sort((a, b) => b.total - a.total);

      return {
        periodo: mes || `${desde || "inicio"} a ${hasta || "hoy"}`,
        totalGastos: Math.round(total * 100) / 100,
        totalGastosFormateado: fmtRD(total),
        cantidadMovimientos: gastos.length,
        pagosTarjetaNoSumados: { pesos: pagosTarjeta.RD, dolares: pagosTarjeta.USD },
        categorias,
      };
    }

    if (name === "consultar_obligaciones_y_pagos") {
      const ventanaDias = Math.min(Math.max(parseInt(args.ventanaDias, 10) || 15, 1), 60);
      const [prestamos, contratos, membresias, seguros, tarjetas, movimientosRaw] = await Promise.all([
        getAll("prestamos"),
        getAll("contratos"),
        getAll("membresias"),
        getAll("seguros"),
        getAll("tarjetas"),
        getAll("movimientos"),
      ]);

      const proximosPagos = [];

      const prestamosActivos = prestamos
        .filter((p) => p.estado === "Activo")
        .map((p) => {
          const tipo = deducirTipoPrestamoMcp(p);
          const prox = calcularProximaFechaPagoPrestamoMcp(p, hoy, true);
          const diaPago =
            Array.isArray(p.diasPago) && p.diasPago.length > 0
              ? p.diasPago.length === 1
                ? p.diasPago[0]
                : p.diasPago
              : p.diaPago ||
                (prox.esEstimada && typeof p.fechaInicio === "string" && p.fechaInicio.split("-")[2]
                  ? parseInt(p.fechaInicio.split("-")[2], 10)
                  : null);
          const cuotaMonto =
            tipo === "pago_unico"
              ? Number(p.montoAPagar ?? p.saldoActual ?? p.montoAprobado) || 0
              : Number(p.cuotaMensual || p.cuota) || 0;
          const item = {
            id: p.id,
            numero: p.numero || null,
            nombre: p.nombre || p.concepto || p.numero || p.entidadName || "Préstamo",
            entidad: p.entidadName || "",
            tipo,
            frecuenciaCuota: p.frecuenciaCuota || "Mensual",
            cuota: cuotaMonto,
            diaPago,
            proximaFechaPago: prox.fecha,
            diasRestantes: prox.diasRestantes,
            fechaEstimada: prox.esEstimada,
            ...(prox.esEstimada ? { notaFecha: "fecha estimada" } : {}),
          };
          if (prox.diasRestantes != null && prox.diasRestantes >= 0 && prox.diasRestantes <= ventanaDias) {
            proximosPagos.push({ tipo: "Préstamo", ...item });
          }
          return item;
        });

      const serviciosActivos = contratos
        .filter((c) => c.estado !== "Cancelado" && c.activo !== false)
        .map((c) => {
          const dias = diasHastaDiaMes(c.diaPago, hoy);
          const item = {
            nombre: c.nombre || c.proveedor || "Servicio",
            monto: Number(c.monto || c.montoEstimado) || 0,
            diaPago: c.diaPago || null,
            diasRestantes: dias,
            metodoPago: c.metodoPago || "",
          };
          if (dias != null && dias <= ventanaDias) {
            proximosPagos.push({ tipo: "Servicio/Contrato", ...item });
          }
          return item;
        });

      const membresiasActivas = membresias
        .filter((m) => m.estado !== "Cancelada" && m.activo !== false)
        .map((m) => {
          const dias = diasHastaDiaMes(m.diaPago, hoy);
          const item = {
            nombre: m.nombre || "Membresía",
            monto: Number(m.monto || m.costo) || 0,
            diaPago: m.diaPago || null,
            diasRestantes: dias,
            frecuencia: m.frecuencia || "Mensual",
          };
          if (dias != null && dias <= ventanaDias) {
            proximosPagos.push({ tipo: "Membresía", ...item });
          }
          return item;
        });

      const diasHasta = (fecha) =>
        fecha ? Math.round((Date.parse(`${fecha}T00:00:00Z`) - Date.parse(`${hoy.fechaStr}T00:00:00Z`)) / 86400000) : null;
      for (const t of tarjetas.filter((x) => x.estado !== "Cancelada")) {
        const d = formatearTarjetaMcp(t, movimientosRaw, hoy);
        const datos = (x) => ({
          pagoMinimo: x.pagoMinimo,
          balanceAlCorte: x.balanceAlCorte,
          faltaPorPagarDelCorte: x.faltaPorPagarDelCorte,
          vencimientoBalanceCorte: x.vencimientoBalanceCorte,
        });
        // Un corte con saldo pendiente manda sobre el próximo día de pago.
        const pendientes = [d.pesos, d.dolares]
          .filter((x) => Number(x.faltaPorPagarDelCorte) > 0 && esFechaReal(x.vencimientoBalanceCorte))
          .map((x) => x.vencimientoBalanceCorte)
          .sort();
        const fechaPago = pendientes[0] || (esFechaReal(d.proximoVencimientoPago) ? d.proximoVencimientoPago : null);
        const dias = diasHasta(fechaPago);
        if (dias != null && dias <= ventanaDias) {
          proximosPagos.push({
            tipo: "Tarjeta de crédito",
            id: t.id,
            nombre: d.nombre,
            diaPago: t.fechaPago || null,
            fechaVencimiento: fechaPago,
            diasRestantes: dias,
            pagoMinimo: d.pesos.pagoMinimo,
            pesos: datos(d.pesos),
            ...(d.manejaDolares ? { dolares: datos(d.dolares) } : {}),
          });
        }
      }

      const segurosActivos = seguros
        .filter((s) => s.estado !== "Cancelado" && s.activo !== false)
        .map((s) => ({
          nombre: s.nombre || s.aseguradora || "Seguro",
          tipo: s.tipo || "General",
          cuota: Number(s.cuota || s.prima) || 0,
          fechaVencimiento: s.fechaVencimiento || null,
        }));

      proximosPagos.sort((a, b) => (a.diasRestantes ?? 999) - (b.diasRestantes ?? 999));

      return {
        fechaReferenciaRD: hoy.fechaStr,
        ventanaDias,
        proximosPagos,
        prestamosActivos,
        serviciosActivos,
        membresiasActivas,
        segurosActivos,
      };
    }

    if (name === "consultar_presupuesto_y_checklist") {
      const diasSnap = await db.collection("config").doc("diasCobro").get();
      const diasCobro = diasSnap.exists ? diasSnap.data() : {};
      const periodo = resolverPeriodoQuincena(args, hoy, diasCobro);

      const [presSnap, checkSnap, categoriasGasto, contratos, prestamos, tarjetas, movimientos, tcSnap] = await Promise.all([
        db.collection("presupuestos").doc(String(periodo.year)).get(),
        db.collection("checklistPagos").doc(periodo.periodoKey).get(),
        getAll("categoriasGasto"),
        getAll("contratos"),
        getAll("prestamos"),
        getAll("tarjetas"),
        getAll("movimientos"),
        db.collection("config").doc("tipoCambioCache").get(),
      ]);

      const presupuesto = presSnap.exists ? presSnap.data() || {} : {};
      const checkItems = checkSnap.exists ? checkSnap.data()?.items || {} : {};
      const periodoHoy = clasificarFechaMcp(hoy.fechaStr, diasCobro) || {
        year: hoy.year,
        month: hoy.month,
        quincena: hoy.day <= 15 ? "Q1" : "Q2",
      };

      const rubrosPresupuesto = [];
      for (const [catName, mesMap] of Object.entries(presupuesto)) {
        if (!catName || catName.startsWith("_") || !mesMap || typeof mesMap !== "object") continue;
        const mesData = mesMap[String(periodo.month)] ?? mesMap[String(periodo.month).padStart(2, "0")];
        const rawMonto = mesData?.[periodo.quincena];
        const monto = Number(rawMonto) || 0;
        if (monto <= 0) continue;
        const saved = checkItems[catName] || {};
        if (saved.eliminado === true) continue;
        rubrosPresupuesto.push({
          itemKey: catName,
          tipo: "categoria",
          nombre: catName,
          montoPresupuestado: Math.round(monto * 100) / 100,
          pagado: Boolean(saved.pagado),
          montoPagado: saved.pagado ? Number(saved.montoPagado ?? monto) : 0,
          metodoPago:
            saved.metodoPago ||
            categoriasGasto.find((c) => normalizarTexto(c.nombre) === normalizarTexto(catName))?.metodoPagoDefault ||
            null,
        });
      }

      const ovKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
      for (const c of contratos) {
        if (c.estado !== "Activo") continue;
        const itemKey = `contrato-${c.id}`;
        const saved = checkItems[itemKey] || {};
        if (saved.eliminado === true) continue;
        const montoOv = c.presupuestoOverrides?.[ovKey];
        const monto = montoOv != null ? Number(montoOv) : Number(c.monto || c.cuota || 0);
        if (monto <= 0 && !saved.pagado) continue;
        rubrosPresupuesto.push({
          itemKey,
          tipo: "contrato",
          nombre: `Contrato ${c.nombre || "Servicio"}${c.entidadName ? ` · ${c.entidadName}` : ""}`,
          montoPresupuestado: Math.round(monto * 100) / 100,
          pagado: Boolean(saved.pagado),
          montoPagado: saved.pagado ? Number(saved.montoPagado ?? monto) : 0,
          metodoPago: saved.metodoPago || c.metodoPago || null,
        });
      }

      const rubrosPrestamos = construirRubrosPrestamosChecklistMcp(
        prestamos,
        movimientos,
        checkItems,
        periodo,
        diasCobro,
        periodoHoy
      );
      rubrosPresupuesto.push(...rubrosPrestamos);
      const cuotasOcultas = construirCuotasOcultasChecklistMcp(
        prestamos,
        movimientos,
        checkItems,
        periodo,
        diasCobro,
        periodoHoy
      );

      const rubrosTarjetas = construirRubrosTarjetasChecklistMcp({
        tarjetas,
        movimientos,
        checkItems,
        periodo,
        diasCobro,
        tipoCambio: tcSnap.exists ? tcSnap.data()?.rates?.USD || null : null,
      }).map(({ linea, ...rubro }) => rubro);
      // Los cortes en dólares llevan su propio total: nunca se suman a los pesos.
      const rubrosUSD = rubrosTarjetas.filter((r) => r.moneda === "USD");
      rubrosPresupuesto.push(...rubrosTarjetas.filter((r) => r.moneda !== "USD"));
      const sumarUSD = (campo) => round2Mcp(rubrosUSD.reduce((a, r) => a + r[campo], 0));
      // Lo que se paga con tarjeta de crédito se lista, pero no suma contra el
      // ingreso de esta quincena: se paga después en la línea de la tarjeta.
      for (const r of rubrosPresupuesto) {
        if ((r.tipo === "categoria" || r.tipo === "contrato") && esMetodoTarjetaCredito(r.metodoPago)) {
          r.conTarjeta = true;
        }
      }
      const rubrosConTarjeta = rubrosPresupuesto.filter((r) => r.conTarjeta);
      const rubrosDelIngreso = rubrosPresupuesto.filter((r) => !r.conTarjeta);
      const todosLosRubros = [...rubrosPresupuesto, ...rubrosUSD];

      const totalPresupuestado = Math.round(
        rubrosDelIngreso.reduce((a, r) => a + (r.montoPresupuestado || 0), 0) * 100
      ) / 100;
      const totalPagado = Math.round(
        rubrosDelIngreso.reduce((a, r) => {
          if (r.pagado) return a + (r.montoPagado || r.montoPresupuestado || 0);
          if (r.esPagoParcial && Number(r.montoPagado) > 0) return a + Number(r.montoPagado);
          return a;
        }, 0) * 100
      ) / 100;

      return {
        periodoKey: periodo.periodoKey,
        anio: periodo.year,
        mes: periodo.month,
        quincena: periodo.quincena,
        totalPresupuestado,
        totalPresupuestadoFormateado: fmtRD(totalPresupuestado),
        totalPagado,
        totalPagadoFormateado: fmtRD(totalPagado),
        totalPendiente: Math.round(Math.max(0, totalPresupuestado - totalPagado) * 100) / 100,
        totalConTarjeta: round2Mcp(rubrosConTarjeta.reduce((a, r) => a + (r.montoPresupuestado || 0), 0)),
        ...(rubrosUSD.length > 0
          ? {
              totalesEnDolares: {
                totalPresupuestado: sumarUSD("montoPresupuestado"),
                totalPagado: sumarUSD("montoPagado"),
                totalPendiente: sumarUSD("montoFaltante"),
              },
            }
          : {}),
        pendientes: todosLosRubros.filter((r) => !r.pagado),
        pagados: todosLosRubros.filter((r) => r.pagado),
        cuotasOcultas,
        categoriasDisponibles: categoriasGasto.map((c) => c.nombre).filter(Boolean).sort(),
      };
    }

    if (name === "consultar_prestamos") {
      const [prestamosRaw, movimientosRaw] = await Promise.all([
        getAll("prestamos"),
        getAll("movimientos"),
      ]);

      const idQuery = typeof args.id === "string" ? args.id.trim() : "";
      const entidadQuery = typeof args.entidad === "string" ? args.entidad.trim() : "";
      const estadoFiltro = typeof args.estado === "string" ? args.estado.trim().toLowerCase() : "todos";
      if (!["activo", "saldado", "todos", ""].includes(estadoFiltro)) {
        throw new Error("El filtro 'estado' debe ser 'activo', 'saldado' o 'todos'.");
      }

      if (idQuery) {
        const encontrado = buscarPrestamoPorIdOCodigo(prestamosRaw, idQuery);
        if (!encontrado) {
          throw new Error(`No se encontró ningún préstamo con ID, código o nombre "${idQuery}".`);
        }
        const detalle = formatearPrestamoMcp(encontrado, movimientosRaw, hoy);
        return {
          fechaReferenciaRD: hoy.fechaStr,
          prestamo: detalle,
        };
      }

      let filtrados = [...prestamosRaw];
      if (entidadQuery) {
        const qNorm = normalizarTexto(entidadQuery);
        filtrados = filtrados.filter((p) => normalizarTexto(p.entidadName || "").includes(qNorm));
      }
      if (estadoFiltro === "activo") {
        filtrados = filtrados.filter((p) => p.estado !== "Pagado");
      } else if (estadoFiltro === "saldado") {
        filtrados = filtrados.filter((p) => p.estado === "Pagado");
      }

      filtrados.sort((a, b) => String(a.numero || a.id).localeCompare(String(b.numero || b.id)));
      const formateados = filtrados.map((p) => formatearPrestamoMcp(p, movimientosRaw, hoy));

      let saldoPendienteTotal = 0;
      const excluidosDeSaldoPendienteTotal = [];
      let totalMensualEnCuotas = 0;
      const excluidosDeTotalMensualEnCuotas = [];
      const prestamosPagoUnico = [];
      const prestamosIncompletos = [];

      for (const item of formateados) {
        if (item.incompleto) {
          prestamosIncompletos.push({
            id: item.id,
            numero: item.numero,
            entidad: item.entidad,
            datosFaltantes: item.datosFaltantes,
          });
        }

        if (item.estado !== "activo") continue;

        if (typeof item.saldoPendiente === "number") {
          saldoPendienteTotal = round2Mcp(saldoPendienteTotal + item.saldoPendiente);
        } else {
          excluidosDeSaldoPendienteTotal.push({
            id: item.id,
            numero: item.numero,
            entidad: item.entidad,
            motivo: "saldoPendiente sin registrar ni monto original para calcularlo",
          });
        }

        if (item.tipo === "pago_unico") {
          prestamosPagoUnico.push({
            id: item.id,
            numero: item.numero,
            entidad: item.entidad,
            esMicrocredito: item.esMicrocredito,
            saldoPendiente: item.saldoPendiente,
            montoAPagar: item.montoAPagar,
            fechaLimite: item.fechaLimite,
          });
          excluidosDeTotalMensualEnCuotas.push({
            id: item.id,
            numero: item.numero,
            entidad: item.entidad,
            tipo: item.tipo,
            motivo: "Préstamo de pago único (reportado aparte, no suma a cuotas mensuales)",
          });
        } else if (typeof item.cuotaMensualEquivalente === "number" && item.cuotaMensualEquivalente > 0) {
          totalMensualEnCuotas = round2Mcp(totalMensualEnCuotas + item.cuotaMensualEquivalente);
        } else {
          excluidosDeTotalMensualEnCuotas.push({
            id: item.id,
            numero: item.numero,
            entidad: item.entidad,
            tipo: item.tipo,
            motivo:
              item.frecuenciaCuota === "Personalizado"
                ? "Frecuencia personalizada con cuotas irregulares"
                : "Sin cuota registrada",
          });
        }
      }

      return {
        fechaReferenciaRD: hoy.fechaStr,
        filtrosAplicados: {
          entidad: entidadQuery || null,
          estado: estadoFiltro || "todos",
        },
        cantidad: formateados.length,
        saldoPendienteTotal,
        saldoPendienteTotalFormateado: fmtRD(saldoPendienteTotal),
        excluidosDeSaldoPendienteTotal,
        totalMensualEnCuotas,
        totalMensualEnCuotasFormateado: fmtRD(totalMensualEnCuotas),
        excluidosDeTotalMensualEnCuotas,
        prestamosPagoUnico: {
          cantidad: prestamosPagoUnico.length,
          totalMontoAPagarConocido: round2Mcp(
            prestamosPagoUnico.reduce(
              (s, x) => s + (typeof x.montoAPagar === "number" ? x.montoAPagar : 0),
              0
            )
          ),
          prestamos: prestamosPagoUnico,
        },
        prestamosIncompletos,
        prestamos: formateados,
      };
    }

    if (name === "auditar_prestamos") {
      const [prestamosRaw, movimientosRaw, checklistsRaw, diasSnap] = await Promise.all([
        getAll("prestamos"),
        getAll("movimientos"),
        getAll("checklistPagos"),
        db.collection("config").doc("diasCobro").get(),
      ]);
      const diasCobro = diasSnap.exists ? diasSnap.data() : {};
      const periodoHoy = clasificarFechaMcp(hoy.fechaStr, diasCobro) || {
        year: hoy.year,
        month: hoy.month,
        quincena: hoy.day <= 15 ? "Q1" : "Q2",
      };
      const checklistsPorPeriodo = {};
      for (const docItem of checklistsRaw) {
        if (docItem?.id) checklistsPorPeriodo[docItem.id] = docItem;
      }
      const reporte = auditarPrestamosYCuotasMcp({
        prestamos: prestamosRaw,
        movimientos: movimientosRaw,
        checklistsPorPeriodo,
        diasCobro,
        periodoHoy,
      });
      return {
        fechaReferenciaRD: hoy.fechaStr,
        ...reporte,
      };
    }

    // ---- HERRAMIENTAS DE ESCRITURA (verificadas contra permitirEscritura en el servidor) ----
    if (WRITE_TOOL_NAMES.has(name)) {
      const cfgSnap = await db.collection("config").doc("claudeMcpAuth").get();
      const cfg = cfgSnap.exists ? cfgSnap.data() : {};
      if (cfg.activo === false || cfg.permitirEscritura !== true) {
        throw new Error(
          "El permiso de escritura MCP está desactivado. Activa el interruptor 'Permitir acciones de escritura desde Claude' en SmartFinance → Configuración → Conector MCP para Claude."
        );
      }
    }

    async function registrarAuditoriaMcp(herramienta, resumen) {
      await db
        .collection("config")
        .doc("claudeMcpAuth")
        .set(
          {
            ultimoCambioMcp: {
              herramienta,
              resumen: sanitizeText(resumen, 220),
              fecha: new Date().toISOString(),
            },
          },
          { merge: true }
        )
        .catch(() => {});
    }

    if (name === "registrar_gasto_rapido") {
      const amount = parsePositiveAmount(args.monto, "monto");
      const rawCat = sanitizeText(args.categoria, 80);
      if (!rawCat) throw new Error("Debes indicar una categoría para el gasto.");
      const fecha = args.fecha ? String(args.fecha).trim() : hoy.fechaStr;
      if (!isValidYmd(fecha)) throw new Error("La fecha debe tener formato YYYY-MM-DD.");

      const [categoriasGasto, cuentas, tarjetas, prestamos] = await Promise.all([
        getAll("categoriasGasto"),
        getAll("cuentas"),
        getAll("tarjetas"),
        args.prestamo ? getAll("prestamos") : Promise.resolve([]),
      ]);

      const catMatch = findByIdOrName(categoriasGasto, rawCat, ["nombre"]);
      const category = catMatch?.nombre || rawCat;
      const cuentaSel = args.cuenta ? findByIdOrName(cuentas, args.cuenta, ["nombre", "entidadName", "banco"]) : null;
      if (args.cuenta && !cuentaSel) {
        throw new Error(`No encontré una cuenta que coincida con "${sanitizeText(args.cuenta, 60)}".`);
      }

      const tarjetaSel = args.tarjeta
        ? findByIdOrName(
            tarjetas.filter((t) => t.estado !== "Cancelada" && t.estado !== "Inactiva"),
            args.tarjeta,
            ["alias", "nombre", "banco", "entidadName"]
          )
        : null;
      if (args.tarjeta && !tarjetaSel) {
        throw new Error(`No encontré una tarjeta activa que coincida con "${sanitizeText(args.tarjeta, 60)}".`);
      }

      const prestamoSel = args.prestamo
        ? findByIdOrName(prestamos, args.prestamo, ["concepto", "numero", "entidadName", "acreedor"])
        : null;

      const usaTarjeta = Boolean(tarjetaSel);
      const metodoPago = usaTarjeta
        ? "Tarjeta de crédito"
        : normalizarMetodoPago(args.metodoPago, cuentaSel ? "Transferencia" : catMatch?.metodoPagoDefault || "Efectivo");
      const monedaTarjeta = usaTarjeta ? (args.monedaTarjeta === "USD" ? "USD" : "RDS") : null;
      const tarjetaNombre = usaTarjeta ? tarjetaSel.alias || tarjetaSel.nombre || "Tarjeta" : "";
      const fechaPagoTarjeta = usaTarjeta ? calcularFechaPagoTarjetaSimple(tarjetaSel, fecha) : null;
      const description = sanitizeText(args.descripcion, 240) || category;
      const clasificacion =
        args.clasificacion === "Fijo" || args.clasificacion === "Variable"
          ? args.clasificacion
          : catMatch?.clasificacion || "Variable";

      const docRef = await db.collection("movimientos").add({
        type: "Gasto",
        category,
        amount,
        description,
        date: fecha,
        clasificacion,
        metodoPago,
        entidadId: catMatch?.entidadId || prestamoSel?.entidadId || null,
        entidadName: catMatch?.entidadName || prestamoSel?.entidadName || "",
        prestamoId: prestamoSel?.id || null,
        prestamoNumero: prestamoSel?.numero || "",
        cuentaId: null,
        cuentaNombre: "",
        cuentaOrigenId: usaTarjeta ? null : cuentaSel?.id || null,
        cuentaOrigenNombre: usaTarjeta ? "" : cuentaSel?.nombre || "",
        tarjetaId: usaTarjeta ? tarjetaSel.id : null,
        tarjetaNombre,
        monedaTarjeta,
        fechaPagoTarjeta,
        pagado: usaTarjeta ? false : null,
        membresiaId: null,
        membresiaNombre: "",
        fuenteIngresoId: null,
        fuenteIngresoNombre: "",
        contratoId: null,
        contratoNombre: "",
        origenChecklist: null,
        gmailMessageId: null,
        origenGmailProveedor: false,
        combustibleTipo: null,
        combustibleSemanaKey: null,
        esNoEsencial: false,
        puntosUsados: 0,
        origen: "mcp-claude",
        createdAt: FieldValue.serverTimestamp(),
      });

      await registrarAuditoriaMcp("registrar_gasto_rapido", `Gasto ${category}: ${fmtRD(amount)} (${description})`);

      return {
        ok: true,
        movimientoId: docRef.id,
        tipo: "Gasto",
        categoria: category,
        monto: amount,
        montoFormateado: monedaTarjeta === "USD" ? `US$${amount.toFixed(2)}` : fmtRD(amount),
        descripcion: description,
        fecha,
        metodoPago,
        cuentaOrigen: usaTarjeta ? null : cuentaSel?.nombre || null,
        tarjeta: usaTarjeta ? tarjetaNombre : null,
        fechaPagoTarjeta,
      };
    }

    if (name === "registrar_ingreso") {
      const amount = parsePositiveAmount(args.monto, "monto");
      const category = sanitizeText(args.categoria, 80) || "Salario";
      const description = sanitizeText(args.descripcion, 240) || category;
      const fecha = args.fecha ? String(args.fecha).trim() : hoy.fechaStr;
      if (!isValidYmd(fecha)) throw new Error("La fecha debe tener formato YYYY-MM-DD.");

      const cuentas = args.cuenta ? await getAll("cuentas") : [];
      const cuentaSel = args.cuenta ? findByIdOrName(cuentas, args.cuenta, ["nombre", "entidadName", "banco"]) : null;
      if (args.cuenta && !cuentaSel) {
        throw new Error(`No encontré una cuenta que coincida con "${sanitizeText(args.cuenta, 60)}".`);
      }

      const docRef = await db.collection("movimientos").add({
        type: "Ingreso",
        category,
        amount,
        description,
        date: fecha,
        clasificacion: null,
        metodoPago: cuentaSel ? "Transferencia" : "Efectivo",
        entidadId: cuentaSel?.entidadId || null,
        entidadName: cuentaSel?.entidadName || "",
        prestamoId: null,
        prestamoNumero: "",
        cuentaId: cuentaSel?.id || null,
        cuentaNombre: cuentaSel?.nombre || "",
        cuentaOrigenId: null,
        cuentaOrigenNombre: "",
        tarjetaId: null,
        tarjetaNombre: "",
        monedaTarjeta: null,
        fechaPagoTarjeta: null,
        pagado: null,
        membresiaId: null,
        membresiaNombre: "",
        fuenteIngresoId: null,
        fuenteIngresoNombre: "",
        contratoId: null,
        contratoNombre: "",
        origenChecklist: null,
        gmailMessageId: null,
        origenGmailProveedor: false,
        combustibleTipo: null,
        combustibleSemanaKey: null,
        esNoEsencial: false,
        puntosUsados: 0,
        origen: "mcp-claude",
        createdAt: FieldValue.serverTimestamp(),
      });

      await registrarAuditoriaMcp("registrar_ingreso", `Ingreso ${category}: ${fmtRD(amount)} (${description})`);

      return {
        ok: true,
        movimientoId: docRef.id,
        tipo: "Ingreso",
        categoria: category,
        monto: amount,
        montoFormateado: fmtRD(amount),
        descripcion: description,
        fecha,
        cuentaDestino: cuentaSel?.nombre || null,
      };
    }

    if (name === "registrar_carga_combustible") {
      const amount = parsePositiveAmount(args.monto, "monto");
      const tipo = args.tipo === "extra" ? "extra" : "trabajo";
      const fecha = args.fecha ? String(args.fecha).trim() : hoy.fechaStr;
      if (!isValidYmd(fecha)) throw new Error("La fecha debe tener formato YYYY-MM-DD.");

      const [planSnap, tarjetas, cuentas] = await Promise.all([
        db.collection("config").doc("planCombustible").get(),
        getAll("tarjetas"),
        args.cuenta ? getAll("cuentas") : Promise.resolve([]),
      ]);

      const plan = planSnap.exists ? planSnap.data() : {};
      const categoriaNombre = sanitizeText(plan.categoriaNombre, 80) || "Combustible";
      const tarjetasActivas = tarjetas.filter((t) => t.estado !== "Cancelada" && t.estado !== "Inactiva");

      let tarjetaSel = null;
      if (args.tarjeta) {
        tarjetaSel = findByIdOrName(tarjetasActivas, args.tarjeta, ["alias", "nombre", "banco", "entidadName"]);
        if (!tarjetaSel) {
          throw new Error(`No encontré una tarjeta activa que coincida con "${sanitizeText(args.tarjeta, 60)}".`);
        }
      } else if (!args.cuenta && (!args.metodoPago || args.metodoPago === "Tarjeta de crédito") && plan.tarjetaId) {
        tarjetaSel = tarjetasActivas.find((t) => t.id === plan.tarjetaId) || null;
      }

      const cuentaSel = args.cuenta ? findByIdOrName(cuentas, args.cuenta, ["nombre", "entidadName", "banco"]) : null;
      if (args.cuenta && !cuentaSel) {
        throw new Error(`No encontré una cuenta que coincida con "${sanitizeText(args.cuenta, 60)}".`);
      }

      const usaTarjeta = Boolean(tarjetaSel) && !cuentaSel;
      const metodoPago = usaTarjeta
        ? "Tarjeta de crédito"
        : normalizarMetodoPago(args.metodoPago, cuentaSel ? "Transferencia" : "Efectivo");
      const tarjetaNombre = usaTarjeta ? tarjetaSel.alias || tarjetaSel.nombre || "Tarjeta" : "";
      const fechaPagoTarjeta = usaTarjeta ? calcularFechaPagoTarjetaSimple(tarjetaSel, fecha) : null;
      const description =
        sanitizeText(args.descripcion, 240) ||
        (tipo === "trabajo" ? "Combustible trabajo (rutina)" : "Combustible viaje extra");

      const docRef = await db.collection("movimientos").add({
        type: "Gasto",
        category: categoriaNombre,
        amount,
        description,
        date: fecha,
        clasificacion: tipo === "trabajo" ? "Fijo" : "Variable",
        metodoPago,
        entidadId: null,
        entidadName: "",
        prestamoId: null,
        prestamoNumero: "",
        cuentaId: null,
        cuentaNombre: "",
        cuentaOrigenId: usaTarjeta ? null : cuentaSel?.id || null,
        cuentaOrigenNombre: usaTarjeta ? "" : cuentaSel?.nombre || "",
        tarjetaId: usaTarjeta ? tarjetaSel.id : null,
        tarjetaNombre,
        monedaTarjeta: usaTarjeta ? "RDS" : null,
        fechaPagoTarjeta,
        pagado: usaTarjeta ? false : null,
        membresiaId: null,
        membresiaNombre: "",
        fuenteIngresoId: null,
        fuenteIngresoNombre: "",
        contratoId: null,
        contratoNombre: "",
        origenChecklist: null,
        gmailMessageId: null,
        origenGmailProveedor: false,
        combustibleTipo: tipo,
        combustibleSemanaKey: null,
        esNoEsencial: false,
        puntosUsados: 0,
        origen: "mcp-claude",
        createdAt: FieldValue.serverTimestamp(),
      });

      await registrarAuditoriaMcp("registrar_carga_combustible", `Combustible (${tipo}): ${fmtRD(amount)}`);

      return {
        ok: true,
        movimientoId: docRef.id,
        categoria: categoriaNombre,
        tipoCombustible: tipo,
        monto: amount,
        montoFormateado: fmtRD(amount),
        fecha,
        descripcion: description,
        metodoPago,
        tarjeta: usaTarjeta ? tarjetaNombre : null,
        cuentaOrigen: usaTarjeta ? null : cuentaSel?.nombre || null,
        fechaPagoTarjeta,
      };
    }

    if (name === "actualizar_presupuesto") {
      const diasSnap = await db.collection("config").doc("diasCobro").get();
      const diasCobro = diasSnap.exists ? diasSnap.data() : {};
      const periodoBase = resolverPeriodoQuincena(args, hoy, diasCobro);
      const tipoObjetivo = String(args.tipoObjetivo || "categoria").trim().toLowerCase();

      // Algunos clientes envían el valor lógico como texto.
      if (args.porDefecto !== undefined && !["true", "false"].includes(String(args.porDefecto))) {
        throw new Error("'porDefecto' debe ser true o false.");
      }
      const porDefecto = String(args.porDefecto) === "true";
      if (porDefecto && args.metodoPago === undefined) {
        throw new Error("'porDefecto' necesita un 'metodoPago'.");
      }
      if (args.metodoPago !== undefined) {
        if (tipoObjetivo !== "categoria" || args.cambios !== undefined) {
          throw new Error("'metodoPago' solo aplica a una categoría, sin 'cambios'.");
        }
        if (!["Efectivo", "Transferencia", "Tarjeta de crédito", "Descuento Nómina"].includes(args.metodoPago)) {
          throw new Error("El 'metodoPago' no es válido.");
        }
        if (porDefecto) {
          if (args.monto !== undefined) throw new Error("Con 'porDefecto' no envíes 'monto': solo cambia el método de la categoría.");
          const nombreCat = normalizarTexto(sanitizeText(args.categoria, 80));
          const catDef = (await getAll("categoriasGasto")).find((c) => nombreCat && normalizarTexto(c.nombre) === nombreCat);
          if (!catDef) throw new Error("No encontré esa categoría de gasto. Revisa el nombre en categoriasDisponibles.");
          await db.collection("categoriasGasto").doc(catDef.id).set({ metodoPagoDefault: args.metodoPago }, { merge: true });
          await registrarAuditoriaMcp(
            "actualizar_presupuesto",
            `Método por defecto de ${catDef.nombre}: ${catDef.metodoPagoDefault || "sin definir"} → ${args.metodoPago}`
          );
          return {
            ok: true,
            categoria: catDef.nombre,
            porDefecto: true,
            metodoAnterior: catDef.metodoPagoDefault || null,
            metodoPago: args.metodoPago,
            sumaContraElIngreso: !esMetodoTarjetaCredito(args.metodoPago),
          };
        }
        const [presSnapM, checkSnapM] = await Promise.all([
          db.collection("presupuestos").doc(String(periodoBase.year)).get(),
          db.collection("checklistPagos").doc(periodoBase.periodoKey).get(),
        ]);
        const pres = presSnapM.exists ? presSnapM.data() || {} : {};
        const buscada = normalizarTexto(sanitizeText(args.categoria, 80));
        const cat = Object.keys(pres).find((k) => !k.startsWith("_") && normalizarTexto(k) === buscada);
        const mesData = cat ? pres[cat]?.[String(periodoBase.month)] ?? pres[cat]?.[String(periodoBase.month).padStart(2, "0")] : null;
        const montoActual = Number(mesData?.[periodoBase.quincena]) || 0;
        const montoNuevo = args.monto !== undefined ? parseNonNegativeAmount(args.monto, "monto") : montoActual;
        if (!cat || !(montoNuevo > 0)) {
          throw new Error("Esa categoría no tiene monto presupuestado en esa quincena. Colócale primero un monto.");
        }
        const catDoc = (await getAll("categoriasGasto")).find((c) => normalizarTexto(c.nombre) === buscada);
        const itemKey = catDoc?.nombre || cat;
        const items = checkSnapM.exists ? checkSnapM.data()?.items || {} : {};
        if (items[itemKey]?.pagado) {
          throw new Error("Ese gasto ya está marcado como pagado; su método no se cambió.");
        }
        if (args.monto !== undefined) {
          await db
            .collection("presupuestos")
            .doc(String(periodoBase.year))
            .set({ [cat]: { [String(periodoBase.month)]: { [periodoBase.quincena]: montoNuevo } } }, { merge: true });
        }
        await db
          .collection("checklistPagos")
          .doc(periodoBase.periodoKey)
          .set({ items: { [itemKey]: { metodoPago: args.metodoPago } } }, { merge: true });
        await registrarAuditoriaMcp(
          "actualizar_presupuesto",
          `${itemKey} (${periodoBase.periodoKey}) se pagará con ${args.metodoPago}: ${fmtRD(montoNuevo)}`
        );
        return {
          ok: true,
          categoria: itemKey,
          periodoKey: periodoBase.periodoKey,
          monto: montoNuevo,
          montoFormateado: fmtRD(montoNuevo),
          metodoPago: args.metodoPago,
          sumaContraElIngreso: !esMetodoTarjetaCredito(args.metodoPago),
        };
      }

      if (tipoObjetivo === "tarjeta" || tipoObjetivo === "contrato" || tipoObjetivo === "prestamo") {
        const nombreObj = sanitizeText(args.categoria, 100);
        if (!nombreObj) throw new Error(`Debes indicar el nombre o ID de la ${tipoObjetivo} en el campo 'categoria'.`);
        const amount = parseNonNegativeAmount(args.monto, "monto");
        const colName =
          tipoObjetivo === "tarjeta" ? "tarjetas" : tipoObjetivo === "contrato" ? "contratos" : "prestamos";
        const docs = await getAll(colName);
        const target = findByIdOrName(docs, nombreObj, ["alias", "nombre", "concepto", "numero", "entidadName"]);
        if (!target) {
          throw new Error(`No encontré ${tipoObjetivo} que coincida con "${nombreObj}".`);
        }
        const monKey = args.moneda === "USD" ? "USD" : "RD";
        const ovKey =
          tipoObjetivo === "tarjeta"
            ? `${periodoBase.year}-${periodoBase.month}-${periodoBase.quincena}-${monKey}`
            : `${periodoBase.year}-${periodoBase.month}-${periodoBase.quincena}`;

        await db
          .collection(colName)
          .doc(target.id)
          .set({ presupuestoOverrides: { [ovKey]: amount } }, { merge: true });

        const label = target.alias || target.nombre || target.concepto || target.numero || target.id;
        await registrarAuditoriaMcp("actualizar_presupuesto", `Presupuesto ${tipoObjetivo} ${label} (${ovKey}): ${fmtRD(amount)}`);

        return {
          ok: true,
          tipoObjetivo,
          nombre: label,
          periodoKey: periodoBase.periodoKey,
          overrideKey: ovKey,
          monto: amount,
          montoFormateado: fmtRD(amount),
        };
      }

      const listaCambios =
        Array.isArray(args.cambios) && args.cambios.length > 0
          ? args.cambios.slice(0, 25)
          : args.categoria != null && args.monto != null
            ? [{ categoria: args.categoria, monto: args.monto, mes: periodoBase.month, quincena: periodoBase.quincena }]
            : [];

      if (listaCambios.length === 0) {
        throw new Error("Debes enviar 'categoria' y 'monto', o una lista en 'cambios'.");
      }

      const [categoriasGasto, presSnap] = await Promise.all([
        getAll("categoriasGasto"),
        db.collection("presupuestos").doc(String(periodoBase.year)).get(),
      ]);
      const presExistente = presSnap.exists ? presSnap.data() || {} : {};
      const existingBudgetKeys = Object.keys(presExistente).filter((k) => !k.startsWith("_"));

      const patch = {};
      const aplicados = [];

      for (const item of listaCambios) {
        const rawCat = sanitizeText(item.categoria, 80);
        if (!isSafeFirestoreKey(rawCat)) {
          throw new Error(`Nombre de categoría inválido: "${rawCat}".`);
        }
        const catMatch = findByIdOrName(categoriasGasto, rawCat, ["nombre"]);
        const budgetKeyMatch = existingBudgetKeys.find((k) => normalizarTexto(k) === normalizarTexto(rawCat));
        const finalCat = catMatch?.nombre || budgetKeyMatch || rawCat;
        const mNum = item.mes != null ? parseInt(item.mes, 10) : periodoBase.month;
        const qStr = String(item.quincena || periodoBase.quincena).trim().toUpperCase();
        if (!Number.isInteger(mNum) || mNum < 1 || mNum > 12) {
          throw new Error(`Mes inválido para "${finalCat}": debe estar entre 1 y 12.`);
        }
        if (qStr !== "Q1" && qStr !== "Q2") {
          throw new Error(`Quincena inválida para "${finalCat}": usa Q1 o Q2.`);
        }
        const amount = parseNonNegativeAmount(item.monto, `monto para ${finalCat}`);
        if (!patch[finalCat]) patch[finalCat] = {};
        if (!patch[finalCat][String(mNum)]) patch[finalCat][String(mNum)] = {};
        patch[finalCat][String(mNum)][qStr] = amount;

        aplicados.push({
          categoria: finalCat,
          anio: periodoBase.year,
          mes: mNum,
          quincena: qStr,
          monto: amount,
          montoFormateado: fmtRD(amount),
        });
      }

      await db.collection("presupuestos").doc(String(periodoBase.year)).set(patch, { merge: true });

      const resumenLog =
        aplicados.length === 1
          ? `Presupuesto ${aplicados[0].categoria} (${aplicados[0].mes}/${aplicados[0].quincena}): ${aplicados[0].montoFormateado}`
          : `Presupuesto actualizado (${aplicados.length} rubros en ${periodoBase.year})`;
      await registrarAuditoriaMcp("actualizar_presupuesto", resumenLog);

      return {
        ok: true,
        anio: periodoBase.year,
        actualizados: aplicados,
      };
    }

    if (name === "marcar_pago_checklist") {
      const query = sanitizeText(args.nombreOClave, 120);
      if (!query) throw new Error("Debes indicar el nombre o clave del ítem del checklist.");

      const pagado = args.pagado !== false;
      const registrarMovimiento = args.registrarMovimiento !== false && pagado;
      const fecha = args.fecha ? String(args.fecha).trim() : hoy.fechaStr;
      if (!isValidYmd(fecha)) throw new Error("La fecha debe tener formato YYYY-MM-DD.");

      const diasSnap = await db.collection("config").doc("diasCobro").get();
      const diasCobro = diasSnap.exists ? diasSnap.data() : {};
      const periodo = resolverPeriodoQuincena(args, hoy, diasCobro);

      const [presSnap, checkSnap, categoriasGasto, contratos, prestamos, tarjetas, cuentas, movimientos, tcSnap] = await Promise.all([
        db.collection("presupuestos").doc(String(periodo.year)).get(),
        db.collection("checklistPagos").doc(periodo.periodoKey).get(),
        getAll("categoriasGasto"),
        getAll("contratos"),
        getAll("prestamos"),
        getAll("tarjetas"),
        getAll("cuentas"),
        getAll("movimientos"),
        db.collection("config").doc("tipoCambioCache").get(),
      ]);

      const presupuesto = presSnap.exists ? presSnap.data() || {} : {};
      const checkItems = checkSnap.exists ? checkSnap.data()?.items || {} : {};
      const ovKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
      const periodoHoy = clasificarFechaMcp(hoy.fechaStr, diasCobro) || {
        year: hoy.year,
        month: hoy.month,
        quincena: hoy.day <= 15 ? "Q1" : "Q2",
      };

      const resolverPrestamoChecklistItem = (p, forcedKey = null) => {
        const cuotasP = resolverCuotasPrestamoEnPeriodoMcp(p, {
          year: periodo.year,
          month: periodo.month,
          quincena: periodo.quincena,
          movimientos,
          diasCobro,
          periodoHoy,
        });
        const cuotaMatch =
          (forcedKey && cuotasP.find((c) => c.key === forcedKey)) ||
          cuotasP[0] ||
          null;
        const itemKey =
          forcedKey ||
          cuotaMatch?.key ||
          (p.frecuenciaCuota === "Quincenal" || esCuotaDivididaEnMesMcp(p, periodo.month, periodo.year)
            ? `prestamo-${p.id}-${periodo.quincena}`
            : `prestamo-${p.id}`);
        const montoDefault = cuotaMatch
          ? Number(cuotaMatch.monto)
          : Number(p.presupuestoOverrides?.[ovKey] ?? p.cuota ?? p.montoAPagar ?? 0);
        return {
          itemKey,
          tipo: "prestamo",
          nombre: p.concepto || p.numero || p.entidadName || "Préstamo",
          montoDefault,
          category: "Pago de préstamo",
          prestamoId: p.id,
          prestamoNumero: p.numero || "",
          entidadId: p.entidadId || null,
          entidadName: p.entidadName || "",
          metodoDefault: p.metodoPago || "Transferencia",
        };
      };

      const tipoCambio = tcSnap.exists ? Number(tcSnap.data()?.rates?.USD) || null : null;
      const rubrosTarjetas = construirRubrosTarjetasChecklistMcp({
        tarjetas,
        movimientos,
        checkItems,
        periodo,
        diasCobro,
        tipoCambio,
      });
      const resolverTarjetaChecklistItem = (rubro) => {
        const l = rubro.linea;
        const esCorte = l.tipoLinea === "corte";
        const esUSD = l.monedaOriginal === "USD";
        let montoDefault = esCorte ? l.montoFaltante : rubro.montoPresupuestado;
        if (esUSD && !esCorte) {
          // La línea está en pesos; el pago se registra en dólares.
          const editado = Math.abs(rubro.montoPresupuestado - l.monto) >= 0.01;
          montoDefault = editado && tipoCambio ? rubro.montoPresupuestado / tipoCambio : l.montoOriginalUSD || 0;
        }
        return {
          itemKey: l.key,
          tipo: "tarjeta",
          nombre: l.nombre,
          montoDefault: round2Mcp(montoDefault),
          category: "Pago de tarjeta",
          entidadId: l.entidadId || null,
          entidadName: l.entidadName || "",
          esTarjetaObjetivo: true,
          tarjetaObjetivoId: l.tarjetaId,
          tarjetaObjetivoNombre: l.tarjetaNombre,
          monedaObjetivo: esUSD ? "USD" : "RD",
          corte: esCorte ? l : null,
          metodoDefault: l.metodoDefault || "Transferencia",
        };
      };

      let resolved = null;

      // 1) Coincidencia exacta por itemKey existente o por prefijo
      if (query.startsWith("contrato-")) {
        const c = contratos.find((x) => `contrato-${x.id}` === query);
        if (c) {
          resolved = {
            itemKey: query,
            tipo: "contrato",
            nombre: `Contrato ${c.nombre || "Servicio"}${c.entidadName ? ` · ${c.entidadName}` : ""}`,
            montoDefault: Number(c.presupuestoOverrides?.[ovKey] ?? c.monto ?? c.cuota ?? 0),
            category: "Pago de servicio",
            contratoId: c.id,
            contratoNombre: c.nombre || "",
            entidadId: c.entidadId || null,
            entidadName: c.entidadName || "",
            metodoDefault: c.metodoPago || "Transferencia",
          };
        }
      } else if (query.startsWith("prestamo-")) {
        const p = prestamos.find((x) => `prestamo-${x.id}` === query || query.startsWith(`prestamo-${x.id}-`));
        if (p) {
          resolved = resolverPrestamoChecklistItem(p, query);
        }
      } else if (query.startsWith("tarjeta-")) {
        const rubro = rubrosTarjetas.find((r) => r.itemKey === query);
        if (rubro) resolved = resolverTarjetaChecklistItem(rubro);
        else if (query.startsWith("tarjeta-corte-") || query.startsWith("tarjeta-consumos-")) {
          throw new Error(
            `Ese pago de tarjeta no está en el checklist de ${periodo.periodoKey}. Revisa la clave y la quincena con consultar_presupuesto_y_checklist.`
          );
        } else if (/-usd(-|$)/.test(query)) {
          throw new Error(`Ese pago en dólares no está en el checklist de ${periodo.periodoKey}.`);
        }
        const t = resolved ? null : tarjetas.find((x) => query.startsWith(`tarjeta-${x.id}-`));
        if (t) {
          resolved = {
            itemKey: query,
            tipo: "tarjeta",
            nombre: `Pago de tarjeta · ${t.alias || t.nombre || "Tarjeta"}`,
            montoDefault: Number(t.presupuestoOverrides?.[`${ovKey}-RD`] ?? t.presupuestoOverrides?.[ovKey] ?? t.saldoActual ?? 0),
            category: "Pago de tarjeta",
            esTarjetaObjetivo: true,
            tarjetaObjetivoId: t.id,
            tarjetaObjetivoNombre: t.alias || t.nombre || "Tarjeta",
            metodoDefault: t.metodoPago || "Transferencia",
          };
        }
      }

      // 2) Buscar por categoría en presupuesto o categoriasGasto
      if (!resolved) {
        const budgetKey = Object.keys(presupuesto).find(
          (k) => !k.startsWith("_") && normalizarTexto(k) === normalizarTexto(query)
        );
        const catMatch = findByIdOrName(categoriasGasto, query, ["nombre"]);
        const finalCat = budgetKey || catMatch?.nombre || null;
        if (finalCat) {
          const mesData =
            presupuesto[finalCat]?.[String(periodo.month)] ??
            presupuesto[finalCat]?.[String(periodo.month).padStart(2, "0")];
          const montoPres = Number(mesData?.[periodo.quincena]) || 0;
          resolved = {
            itemKey: finalCat,
            tipo: "categoria",
            nombre: finalCat,
            montoDefault: montoPres,
            category: finalCat,
            clasificacion: catMatch?.clasificacion || "Fijo",
            entidadId: catMatch?.entidadId || null,
            entidadName: catMatch?.entidadName || "",
            metodoDefault: catMatch?.metodoPagoDefault || "Efectivo",
          };
        }
      }

      // 3) Buscar contrato, préstamo o tarjeta por nombre
      if (!resolved) {
        const c = findByIdOrName(
          contratos.filter((x) => x.estado === "Activo"),
          query,
          ["nombre", "entidadName"]
        );
        if (c) {
          resolved = {
            itemKey: `contrato-${c.id}`,
            tipo: "contrato",
            nombre: `Contrato ${c.nombre || "Servicio"}${c.entidadName ? ` · ${c.entidadName}` : ""}`,
            montoDefault: Number(c.presupuestoOverrides?.[ovKey] ?? c.monto ?? c.cuota ?? 0),
            category: "Pago de servicio",
            contratoId: c.id,
            contratoNombre: c.nombre || "",
            entidadId: c.entidadId || null,
            entidadName: c.entidadName || "",
            metodoDefault: c.metodoPago || "Transferencia",
          };
        }
      }
      if (!resolved) {
        const p = findByIdOrName(
          prestamos.filter((x) => x.estado !== "Pagado" && x.estado !== "Cancelado"),
          query,
          ["concepto", "numero", "entidadName", "acreedor"]
        );
        if (p) {
          resolved = resolverPrestamoChecklistItem(p, null);
        }
      }
      if (!resolved) {
        const t = findByIdOrName(
          tarjetas.filter((x) => x.estado !== "Cancelada" && x.estado !== "Inactiva"),
          query,
          ["alias", "nombre", "banco", "entidadName"]
        );
        const lineasT = t ? rubrosTarjetas.filter((r) => r.tarjetaId === t.id && r.linea.tipoLinea !== "consumos") : [];
        const lineaRD = lineasT.find((r) => r.linea.monedaOriginal !== "USD");
        if (lineaRD) {
          resolved = resolverTarjetaChecklistItem(lineaRD);
        } else if (lineasT.length > 0) {
          throw new Error(
            `En ${periodo.periodoKey} esa tarjeta solo tiene un pago en dólares. Usa su clave exacta: ${lineasT[0].itemKey}.`
          );
        } else if (t) {
          resolved = {
            itemKey: `tarjeta-${t.id}-rd-${periodo.year}-${periodo.month}`,
            tipo: "tarjeta",
            nombre: `Pago de tarjeta · ${t.alias || t.nombre || "Tarjeta"}`,
            montoDefault: Number(t.presupuestoOverrides?.[`${ovKey}-RD`] ?? t.presupuestoOverrides?.[ovKey] ?? t.saldoActual ?? 0),
            category: "Pago de tarjeta",
            esTarjetaObjetivo: true,
            tarjetaObjetivoId: t.id,
            tarjetaObjetivoNombre: t.alias || t.nombre || "Tarjeta",
            metodoDefault: t.metodoPago || "Transferencia",
          };
        }
      }
      if (!resolved) {
        if (!isSafeFirestoreKey(query)) {
          throw new Error(`Clave o nombre de ítem inválido: "${query}".`);
        }
        resolved = {
          itemKey: query,
          tipo: "categoria",
          nombre: query,
          montoDefault: 0,
          category: query,
          clasificacion: "Variable",
          metodoDefault: "Efectivo",
        };
      }

      const prevItem = checkItems[resolved.itemKey] || {};
      const fmtItem = (n) => fmtMonedaTarjeta(resolved.monedaObjetivo, n);

      // El estado de un corte sale de los pagos reales: no se marca ni se desmarca a mano.
      if (resolved.corte) {
        if (!pagado || !registrarMovimiento) {
          throw new Error(
            "El balance al corte se marca solo con los pagos registrados. Para pagarlo usa registrarMovimiento: true; para corregirlo, edita el pago en la app."
          );
        }
        if (resolved.montoDefault <= 0) {
          throw new Error(`"${resolved.nombre}" ya está pagado por completo. No se registró otro pago.`);
        }
        if (fecha <= resolved.corte.fechaCorte) {
          throw new Error(
            `La fecha del pago debe ser posterior al corte (${resolved.corte.fechaCorte}); un pago anterior ya está incluido en ese balance.`
          );
        }
      }

      if (!pagado) {
        await db
          .collection("checklistPagos")
          .doc(periodo.periodoKey)
          .set(
            {
              items: {
                [resolved.itemKey]: {
                  ...prevItem,
                  pagado: false,
                },
              },
            },
            { merge: true }
          );

        await registrarAuditoriaMcp("marcar_pago_checklist", `Desmarcado en checklist (${periodo.periodoKey}): ${resolved.nombre}`);

        return {
          ok: true,
          periodoKey: periodo.periodoKey,
          itemKey: resolved.itemKey,
          nombre: resolved.nombre,
          pagado: false,
          movimientoId: null,
        };
      }

      const montoFinal =
        args.monto != null
          ? parsePositiveAmount(args.monto, "monto")
          : resolved.montoDefault > 0
            ? Math.round(resolved.montoDefault * 100) / 100
            : Number(prevItem.montoPagado) > 0
              ? Number(prevItem.montoPagado)
              : null;

      if (!montoFinal) {
        throw new Error(
          `El ítem "${resolved.nombre}" no tiene monto presupuestado en ${periodo.periodoKey}. Indica el 'monto' para marcarlo como pagado.`
        );
      }

      const cuentaSel = args.cuenta ? findByIdOrName(cuentas, args.cuenta, ["nombre", "entidadName", "banco"]) : null;
      if (args.cuenta && !cuentaSel) {
        throw new Error(`No encontré una cuenta que coincida con "${sanitizeText(args.cuenta, 60)}".`);
      }

      const tarjetaPagoSel =
        args.tarjeta && !resolved.esTarjetaObjetivo
          ? findByIdOrName(
              tarjetas.filter((t) => t.estado !== "Cancelada" && t.estado !== "Inactiva"),
              args.tarjeta,
              ["alias", "nombre", "banco", "entidadName"]
            )
          : null;
      if (args.tarjeta && !resolved.esTarjetaObjetivo && !tarjetaPagoSel) {
        throw new Error(`No encontré una tarjeta activa que coincida con "${sanitizeText(args.tarjeta, 60)}".`);
      }

      const usaTarjetaCredito = Boolean(tarjetaPagoSel);
      const metodoPago = usaTarjetaCredito
        ? "Tarjeta de crédito"
        : normalizarMetodoPago(args.metodoPago, cuentaSel ? "Transferencia" : prevItem.metodoPago || resolved.metodoDefault || "Efectivo");
      const tarjetaPagoNombre = usaTarjetaCredito ? tarjetaPagoSel.alias || tarjetaPagoSel.nombre || "Tarjeta" : "";
      const esPagoUSD = resolved.monedaObjetivo === "USD";
      if (args.montoPesosCuenta != null && !esPagoUSD) {
        throw new Error("'montoPesosCuenta' solo aplica a pagos de tarjeta en dólares.");
      }
      if (esPagoUSD && registrarMovimiento && cuentaSel && args.montoPesosCuenta == null) {
        throw new Error("Es un pago en dólares: indica en 'montoPesosCuenta' los pesos que salieron de la cuenta.");
      }
      const pesosCuenta =
        esPagoUSD && args.montoPesosCuenta != null ? parsePositiveAmount(args.montoPesosCuenta, "montoPesosCuenta") : null;
      const fechaPagoTarjeta = usaTarjetaCredito ? calcularFechaPagoTarjetaSimple(tarjetaPagoSel, fecha) : null;

      // Flujo protegido y atómico para cuotas de préstamo (Regla 2: nunca marcar sin movimiento real enlazado)
      if (resolved.tipo === "prestamo") {
        const prestamoObj = prestamos.find((x) => x.id === resolved.prestamoId) || null;
        const montoCuotaObj = resolved.montoDefault > 0 ? round2Mcp(resolved.montoDefault) : montoFinal;

        const movsYaEnlazados = (movimientos || []).filter(
          (m) =>
            esMovimientoPagoPrestamoMcp(m) &&
            m.esAbonoCapital !== true &&
            m.origenChecklist?.periodoKey === periodo.periodoKey &&
            m.origenChecklist?.itemKey === resolved.itemKey
        );
        const idsYaEnlazados = movsYaEnlazados.map((m) => m.id).filter(Boolean);
        const montoYaEnlazado = round2Mcp(
          movsYaEnlazados.reduce((s, m) => s + (Number(m.amount ?? m.monto) || 0), 0)
        );

        const movimientoIdArg = typeof args.movimientoId === "string" ? args.movimientoId.trim() : "";

        if (!registrarMovimiento) {
          if (movimientoIdArg) {
            const movExistente = movimientos.find((m) => m.id === movimientoIdArg);
            if (!movExistente) {
              throw new Error(`No encontré el movimiento con ID "${movimientoIdArg}". No se modificó el checklist.`);
            }
            if (!prestamoObj || !movimientoPerteneceAPrestamoMcp(movExistente, prestamoObj)) {
              throw new Error(
                `El movimiento "${movimientoIdArg}" no es un pago real de este préstamo. No se modificó el checklist.`
              );
            }
            const origExist = movExistente.origenChecklist;
            if (
              origExist &&
              origExist.itemKey &&
              (origExist.periodoKey !== periodo.periodoKey || origExist.itemKey !== resolved.itemKey)
            ) {
              throw new Error(
                `El movimiento "${movimientoIdArg}" ya está enlazado a otra cuota (${origExist.periodoKey} · ${origExist.itemKey}). Un mismo pago no puede cubrir dos cuotas.`
              );
            }

            const yaContado = idsYaEnlazados.includes(movExistente.id);
            const montoMov = round2Mcp(Number(movExistente.amount ?? movExistente.monto) || 0);
            const montoAcumulado = yaContado ? montoYaEnlazado : round2Mcp(montoYaEnlazado + montoMov);
            const idsFinales = yaContado ? idsYaEnlazados : [...idsYaEnlazados, movExistente.id];
            const esCompleto = montoAcumulado >= montoCuotaObj - 0.01;
            const montoFaltante = round2Mcp(Math.max(montoCuotaObj - montoAcumulado, 0));

            const batch = db.batch();
            batch.update(db.collection("movimientos").doc(movExistente.id), {
              origenChecklist: { periodoKey: periodo.periodoKey, itemKey: resolved.itemKey },
              updatedAt: FieldValue.serverTimestamp(),
            });
            batch.set(
              db.collection("checklistPagos").doc(periodo.periodoKey),
              {
                items: {
                  [resolved.itemKey]: {
                    ...prevItem,
                    pagado: esCompleto,
                    pagoParcial: !esCompleto,
                    metodoPago: movExistente.metodoPago || metodoPago,
                    montoPagado: montoAcumulado,
                    montoCuota: montoCuotaObj,
                    montoFaltante,
                    movimientoId: movExistente.id,
                    movimientoIds: idsFinales,
                    nombre: resolved.nombre,
                  },
                },
              },
              { merge: true }
            );
            await batch.commit();

            await registrarAuditoriaMcp(
              "marcar_pago_checklist",
              `Enlazado movimiento ${movExistente.id} a cuota (${periodo.periodoKey}): ${resolved.nombre} (${fmtRD(montoAcumulado)})`
            );

            return {
              ok: true,
              periodoKey: periodo.periodoKey,
              itemKey: resolved.itemKey,
              nombre: resolved.nombre,
              pagado: esCompleto,
              esPagoParcial: !esCompleto,
              estadoPagoCuota: esCompleto ? "pagado" : "parcial",
              montoCuota: montoCuotaObj,
              montoPagado: montoAcumulado,
              montoFaltante,
              montoFormateado: fmtRD(montoAcumulado),
              metodoPago: movExistente.metodoPago || metodoPago,
              movimientoId: movExistente.id,
              movimientoIds: idsFinales,
              enlazadoExistente: true,
            };
          }

          if (movsYaEnlazados.length > 0 && montoYaEnlazado >= montoCuotaObj - 0.01) {
            await db
              .collection("checklistPagos")
              .doc(periodo.periodoKey)
              .set(
                {
                  items: {
                    [resolved.itemKey]: {
                      ...prevItem,
                      pagado: true,
                      pagoParcial: false,
                      metodoPago: movsYaEnlazados[movsYaEnlazados.length - 1]?.metodoPago || metodoPago,
                      montoPagado: montoYaEnlazado,
                      montoCuota: montoCuotaObj,
                      montoFaltante: 0,
                      movimientoId: idsYaEnlazados[idsYaEnlazados.length - 1] || null,
                      movimientoIds: idsYaEnlazados,
                      nombre: resolved.nombre,
                    },
                  },
                },
                { merge: true }
              );

            await registrarAuditoriaMcp(
              "marcar_pago_checklist",
              `Confirmada cuota con pago ya enlazado (${periodo.periodoKey}): ${resolved.nombre} (${fmtRD(montoYaEnlazado)})`
            );

            return {
              ok: true,
              periodoKey: periodo.periodoKey,
              itemKey: resolved.itemKey,
              nombre: resolved.nombre,
              pagado: true,
              esPagoParcial: false,
              estadoPagoCuota: "pagado",
              montoCuota: montoCuotaObj,
              montoPagado: montoYaEnlazado,
              montoFaltante: 0,
              montoFormateado: fmtRD(montoYaEnlazado),
              movimientoId: idsYaEnlazados[idsYaEnlazados.length - 1] || null,
              movimientoIds: idsYaEnlazados,
            };
          }

          throw new Error(
            `No se puede marcar la cuota de préstamo "${resolved.nombre}" (${resolved.itemKey}) como pagada sin un movimiento de pago real enlazado. Usa registrarMovimiento: true para crear el pago y marcar la cuota de forma atómica, o indica el 'movimientoId' de un pago existente sin enlazar.`
          );
        }

        // registrarMovimiento === true: crear movimiento + actualizar checklist en un solo batch atómico
        const movRef = db.collection("movimientos").doc();
        const nuevoMovPayload = {
          type: "Gasto",
          category: "Pago de préstamo",
          amount: montoFinal,
          description: resolved.nombre,
          date: fecha,
          clasificacion: resolved.clasificacion || "Fijo",
          metodoPago,
          entidadId: resolved.entidadId || null,
          entidadName: resolved.entidadName || "",
          prestamoId: resolved.prestamoId || null,
          prestamoNumero: resolved.prestamoNumero || "",
          cuentaId: null,
          cuentaNombre: "",
          cuentaOrigenId: usaTarjetaCredito ? null : cuentaSel?.id || null,
          cuentaOrigenNombre: usaTarjetaCredito ? "" : cuentaSel?.nombre || "",
          tarjetaId: usaTarjetaCredito ? tarjetaPagoSel.id : null,
          tarjetaNombre: usaTarjetaCredito ? tarjetaPagoNombre : "",
          monedaTarjeta: usaTarjetaCredito ? "RDS" : null,
          fechaPagoTarjeta,
          pagado: usaTarjetaCredito ? false : null,
          membresiaId: null,
          membresiaNombre: "",
          fuenteIngresoId: null,
          fuenteIngresoNombre: "",
          contratoId: null,
          contratoNombre: "",
          origenChecklist: { periodoKey: periodo.periodoKey, itemKey: resolved.itemKey },
          gmailMessageId: null,
          origenGmailProveedor: false,
          combustibleTipo: null,
          combustibleSemanaKey: null,
          esNoEsencial: false,
          puntosUsados: 0,
          origen: "mcp-claude",
          createdAt: FieldValue.serverTimestamp(),
        };

        const montoAcumulado = round2Mcp(montoYaEnlazado + montoFinal);
        const idsFinales = [...idsYaEnlazados, movRef.id];
        const esCompleto = montoAcumulado >= montoCuotaObj - 0.01;
        const montoFaltante = round2Mcp(Math.max(montoCuotaObj - montoAcumulado, 0));

        const batch = db.batch();
        batch.set(movRef, nuevoMovPayload);
        batch.set(
          db.collection("checklistPagos").doc(periodo.periodoKey),
          {
            items: {
              [resolved.itemKey]: {
                ...prevItem,
                pagado: esCompleto,
                pagoParcial: !esCompleto,
                metodoPago,
                montoPagado: montoAcumulado,
                montoCuota: montoCuotaObj,
                montoFaltante,
                movimientoId: movRef.id,
                movimientoIds: idsFinales,
                nombre: resolved.nombre,
                cuentaOrigenId: usaTarjetaCredito ? null : cuentaSel?.id || null,
                cuentaOrigenNombre: usaTarjetaCredito ? "" : cuentaSel?.nombre || "",
                tarjetaId: usaTarjetaCredito ? tarjetaPagoSel.id : prevItem.tarjetaId || null,
                tarjetaNombre: usaTarjetaCredito ? tarjetaPagoNombre : prevItem.tarjetaNombre || "",
                fechaPagoTarjeta: usaTarjetaCredito ? fechaPagoTarjeta : null,
              },
            },
          },
          { merge: true }
        );
        await batch.commit();

        let avisoPrestamoListoParaSaldar = null;
        if (prestamoObj && prestamoObj.estado !== "Pagado") {
          const covDespues = evaluarCoberturaPagosPrestamoMcp(prestamoObj, [
            ...movimientos,
            { id: movRef.id, ...nuevoMovPayload },
          ]);
          if (covDespues.cubierto) {
            avisoPrestamoListoParaSaldar = `Los pagos registrados ya cubren el total adeudado de "${resolved.nombre}" (${fmtRD(covDespues.totalPagado)} / ${fmtRD(covDespues.totalAdeudado)}). El estado del préstamo no se cambió automáticamente; puedes marcarlo como saldado desde la app cuando lo decidas.`;
          }
        }

        await registrarAuditoriaMcp(
          "marcar_pago_checklist",
          `${esCompleto ? "Pagado" : "Pago parcial"} en checklist (${periodo.periodoKey}): ${resolved.nombre} (${fmtRD(montoFinal)})`
        );

        return {
          ok: true,
          periodoKey: periodo.periodoKey,
          itemKey: resolved.itemKey,
          nombre: resolved.nombre,
          pagado: esCompleto,
          esPagoParcial: !esCompleto,
          estadoPagoCuota: esCompleto ? "pagado" : "parcial",
          montoCuota: montoCuotaObj,
          montoPagado: montoAcumulado,
          montoFaltante,
          montoFormateado: fmtRD(montoAcumulado),
          metodoPago,
          cuentaOrigen: usaTarjetaCredito ? null : cuentaSel?.nombre || null,
          tarjeta: usaTarjetaCredito ? tarjetaPagoNombre : null,
          movimientoId: movRef.id,
          movimientoIds: idsFinales,
          avisoPrestamoListoParaSaldar,
        };
      }

      let movimientoId = null;
      if (registrarMovimiento) {
        const movRef = await db.collection("movimientos").add({
          type: "Gasto",
          category: resolved.category,
          amount: montoFinal,
          description: resolved.nombre,
          date: fecha,
          clasificacion: resolved.clasificacion || "Fijo",
          metodoPago,
          entidadId: resolved.entidadId || null,
          entidadName: resolved.entidadName || "",
          prestamoId: resolved.prestamoId || null,
          prestamoNumero: resolved.prestamoNumero || "",
          cuentaId: null,
          cuentaNombre: "",
          cuentaOrigenId: usaTarjetaCredito ? null : cuentaSel?.id || null,
          cuentaOrigenNombre: usaTarjetaCredito ? "" : cuentaSel?.nombre || "",
          tarjetaId: resolved.esTarjetaObjetivo
            ? resolved.tarjetaObjetivoId
            : usaTarjetaCredito
              ? tarjetaPagoSel.id
              : null,
          tarjetaNombre: resolved.esTarjetaObjetivo
            ? resolved.tarjetaObjetivoNombre
            : usaTarjetaCredito
              ? tarjetaPagoNombre
              : "",
          monedaTarjeta: esPagoUSD ? "USD" : resolved.esTarjetaObjetivo || usaTarjetaCredito ? "RDS" : null,
          ...(pesosCuenta != null ? { montoCuentaOrigen: pesosCuenta } : {}),
          fechaPagoTarjeta,
          pagado: usaTarjetaCredito ? false : null,
          membresiaId: null,
          membresiaNombre: "",
          fuenteIngresoId: null,
          fuenteIngresoNombre: "",
          contratoId: resolved.contratoId || null,
          contratoNombre: resolved.contratoNombre || "",
          origenChecklist: { periodoKey: periodo.periodoKey, itemKey: resolved.itemKey },
          gmailMessageId: null,
          origenGmailProveedor: false,
          combustibleTipo: null,
          combustibleSemanaKey: null,
          esNoEsencial: false,
          puntosUsados: 0,
          origen: "mcp-claude",
          createdAt: FieldValue.serverTimestamp(),
        });
        movimientoId = movRef.id;
      }

      if (resolved.corte) {
        const totalPagado = round2Mcp(resolved.corte.montoPagado + montoFinal);
        const falta = round2Mcp(Math.max(resolved.corte.monto - totalPagado, 0));
        const completo = falta < 0.01;
        await registrarAuditoriaMcp(
          "marcar_pago_checklist",
          `${completo ? "Pagado" : "Pago parcial"} en checklist (${periodo.periodoKey}): ${resolved.nombre} (${fmtItem(montoFinal)})`
        );
        return {
          ok: true,
          periodoKey: periodo.periodoKey,
          itemKey: resolved.itemKey,
          nombre: resolved.nombre,
          moneda: resolved.monedaObjetivo,
          pagado: completo,
          esPagoParcial: !completo,
          estado: completo ? "pagado" : "pago parcial",
          montoPagado: montoFinal,
          montoFormateado: fmtItem(montoFinal),
          balanceAlCorte: resolved.corte.monto,
          totalPagadoDelCorte: totalPagado,
          montoFaltante: falta,
          ...(pesosCuenta != null ? { montoPesosCuenta: pesosCuenta } : {}),
          metodoPago,
          cuentaOrigen: cuentaSel?.nombre || null,
          movimientoId,
        };
      }

      // La línea del checklist está en pesos aunque el pago sea en dólares.
      const montoChecklist = esPagoUSD ? pesosCuenta ?? round2Mcp(montoFinal * (tipoCambio || 1)) : montoFinal;
      await db
        .collection("checklistPagos")
        .doc(periodo.periodoKey)
        .set(
          {
            items: {
              [resolved.itemKey]: {
                ...prevItem,
                pagado: true,
                metodoPago,
                montoPagado: montoChecklist,
                nombre: resolved.nombre,
                cuentaOrigenId: usaTarjetaCredito ? null : cuentaSel?.id || null,
                cuentaOrigenNombre: usaTarjetaCredito ? "" : cuentaSel?.nombre || "",
                tarjetaId: usaTarjetaCredito ? tarjetaPagoSel.id : prevItem.tarjetaId || null,
                tarjetaNombre: usaTarjetaCredito ? tarjetaPagoNombre : prevItem.tarjetaNombre || "",
                fechaPagoTarjeta: usaTarjetaCredito ? fechaPagoTarjeta : null,
              },
            },
          },
          { merge: true }
        );

      await registrarAuditoriaMcp(
        "marcar_pago_checklist",
        `Pagado en checklist (${periodo.periodoKey}): ${resolved.nombre} (${fmtItem(montoFinal)})`
      );

      return {
        ok: true,
        periodoKey: periodo.periodoKey,
        itemKey: resolved.itemKey,
        nombre: resolved.nombre,
        ...(resolved.monedaObjetivo ? { moneda: resolved.monedaObjetivo } : {}),
        pagado: true,
        montoPagado: montoFinal,
        montoFormateado: fmtItem(montoFinal),
        metodoPago,
        cuentaOrigen: usaTarjetaCredito ? null : cuentaSel?.nombre || null,
        tarjeta: usaTarjetaCredito ? tarjetaPagoNombre : null,
        movimientoId,
      };
    }

    if (name === "crear_recordatorio_calendario") {
      const titulo = sanitizeText(args.titulo, 140);
      if (!titulo) throw new Error("Debes indicar un título para el recordatorio.");
      const fecha = String(args.fecha || "").trim();
      if (!isValidYmd(fecha)) throw new Error("La fecha debe tener formato YYYY-MM-DD.");
      const allowedTipos = new Set(["Pago", "Vencimiento", "Recordatorio", "Mantenimiento", "Tarea", "Otro"]);
      const tipo = allowedTipos.has(args.tipo) ? args.tipo : "Pago";
      const hora = args.hora && /^\d{2}:\d{2}$/.test(String(args.hora).trim()) ? String(args.hora).trim() : "";
      const montoEstimado = args.montoEstimado != null ? parseNonNegativeAmount(args.montoEstimado, "montoEstimado") : null;
      const diasAviso =
        args.diasAviso != null ? Math.min(30, Math.max(0, parseInt(args.diasAviso, 10) || 0)) : 1;
      const notas = sanitizeText(args.notas, 400);
      const categoriaGasto = sanitizeText(args.categoriaGasto, 80) || null;

      const docRef = await db.collection("calendario").add({
        titulo,
        tipo,
        fecha,
        hora,
        entidadId: null,
        entidadName: "",
        diasAviso,
        estado: "Pendiente",
        notas,
        categoriaGasto,
        montoEstimado,
        tipoMantenimiento: null,
        activoId: null,
        activoNombre: null,
        kilometraje: null,
        origen: "mcp-claude",
        createdAt: FieldValue.serverTimestamp(),
      });

      await registrarAuditoriaMcp("crear_recordatorio_calendario", `Recordatorio ${fecha}: ${titulo}`);

      return {
        ok: true,
        eventoId: docRef.id,
        titulo,
        tipo,
        fecha,
        hora: hora || null,
        montoEstimado,
        diasAviso,
      };
    }

    if (name === "consultar_tareas") {
      const todas = args.incluirCompletadas === true || args.incluirCompletadas === "true";
      const snap = await db.collection("calendario").where("tipo", "==", "Tarea").get();
      const tareas = snap.docs
        .map((d) => {
          const t = d.data() || {};
          return { id: d.id, titulo: t.titulo || "", fecha: t.fecha || null, hora: t.hora || null, estado: t.estado || "Pendiente" };
        })
        .filter((t) => todas || t.estado === "Pendiente")
        .sort((a, b) => String(a.fecha || "9").localeCompare(String(b.fecha || "9")));
      return { total: tareas.length, tareas: tareas.slice(0, 200) };
    }

    if (name === "eliminar_tarea") {
      const leer = (k) => (typeof args[k] === "string" ? args[k].trim() : "");
      if (args.autorizadoPorUsuario !== true) {
        throw new Error("Falta la autorización del usuario. Dile el título y la fecha de la tarea y espera su sí antes de eliminarla.");
      }
      const id = leer("id");
      if (!id || id.includes("/")) throw new Error("Debes indicar el 'id' de la tarea. Consúltalo con consultar_tareas.");
      const ref = db.collection("calendario").doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw new Error("No existe una tarea con ese ID.");
      const tarea = snap.data() || {};
      if (tarea.tipo !== "Tarea") throw new Error("Ese evento no es una tarea; no se puede eliminar desde aquí.");
      if (normalizarTexto(tarea.titulo || "") !== normalizarTexto(leer("titulo")) || (tarea.fecha || "") !== leer("fecha")) {
        throw new Error("El título o la fecha no coinciden con la tarea guardada. Vuelve a consultar consultar_tareas; no se eliminó nada.");
      }
      await ref.delete();
      await registrarAuditoriaMcp("eliminar_tarea", `Tarea eliminada ${tarea.fecha || "sin fecha"}: ${tarea.titulo || ""}`);
      return { ok: true, eliminada: { id, titulo: tarea.titulo || "", fecha: tarea.fecha || null } };
    }

    if (name === "consultar_catalogo_productos") {
      const nombreQ = normalizarTexto(args.nombre || "");
      const categoriaQ = normalizarTexto(args.categoria || "");
      const incluirInactivos = args.incluirInactivos === true;
      const limite = Math.min(Math.max(parseInt(args.limite, 10) || 20, 1), 50);

      const productos = await getAll("productos");
      productos.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "es"));

      const universo = incluirInactivos ? productos : productos.filter((p) => p.activo !== false);

      const categoriasDisponibles = Array.from(
        new Set(universo.map((p) => String(p.category || "").trim()).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b, "es"));

      const filtrados = universo.filter((p) => {
        if (categoriaQ) {
          const catNorm = normalizarTexto(p.category || "");
          if (!catNorm.includes(categoriaQ)) return false;
        }
        if (nombreQ) {
          const haystack = normalizarTexto(
            `${p.name || ""} ${p.tienda || ""} ${p.entidadName || ""} ${p.codigoBarras || ""}`
          );
          if (!haystack.includes(nombreQ)) return false;
        }
        return true;
      });

      const items = filtrados.slice(0, limite).map((p) => formatearProductoCatalogo(p, hoy.fechaStr));

      return {
        fechaReferenciaRD: hoy.fechaStr,
        filtrosAplicados: {
          nombre: sanitizeText(args.nombre, 100) || null,
          categoria: sanitizeText(args.categoria, 80) || null,
          incluirInactivos,
          limite,
        },
        totalCatalogo: universo.length,
        totalCoincidencias: filtrados.length,
        devueltos: items.length,
        hayMas: filtrados.length > limite,
        categoriasDisponibles,
        productos: items,
      };
    }

    if (name === "consultar_ordenes_compra") {
      const idBuscado = sanitizeText(args.id, 80);
      const estadoFiltro = sanitizeText(args.estado, 60);
      const desde = args.desde ? String(args.desde).trim() : null;
      const hasta = args.hasta ? String(args.hasta).trim() : null;
      if (desde && !isValidYmd(desde)) throw new Error("El parámetro 'desde' debe tener formato YYYY-MM-DD.");
      if (hasta && !isValidYmd(hasta)) throw new Error("El parámetro 'hasta' debe tener formato YYYY-MM-DD.");
      const limite = Math.min(Math.max(parseInt(args.limite, 10) || 20, 1), 50);

      const ordenes = await getAll("ordenesCompra");

      const formatearOrden = (o) => {
        const rawItems = Array.isArray(o.items) ? o.items : [];
        const itemsDetalle = rawItems.map((it) => {
          const cantidad = Number(it.cantidad) || 0;
          const precioUnitario =
            it.precioUnitario != null && Number.isFinite(Number(it.precioUnitario)) ? Number(it.precioUnitario) : null;
          const subtotal = precioUnitario != null ? Math.round(cantidad * precioUnitario * 100) / 100 : null;
          return {
            productoId: it.productId || it.productoId || null,
            nombre: it.productName || it.nombre || "",
            cantidad,
            precioUnitario,
            subtotal,
          };
        });
        const total = Math.round(
          itemsDetalle.reduce((acc, it) => acc + (it.subtotal != null ? it.subtotal : 0), 0) * 100
        ) / 100;
        return {
          id: o.id,
          folio: o.folio || null,
          fecha: o.fecha || null,
          estado: o.estado || "Borrador",
          modalidad: o.modalidad || null,
          proveedorId: o.proveedorId || null,
          proveedorNombre: o.proveedorNombre || "",
          categoriaGasto: o.categoriaGasto || null,
          fechaPlaneada: o.fechaPlaneada || null,
          notas: o.notas || "",
          cantidadProductos: itemsDetalle.length,
          items: itemsDetalle,
          total,
          totalFormateado: fmtRD(total),
        };
      };

      if (idBuscado) {
        const idNorm = normalizarTexto(idBuscado);
        const match = ordenes.find(
          (o) => o.id === idBuscado || (o.folio && normalizarTexto(o.folio) === idNorm)
        );
        if (!match) {
          throw new Error(`No se encontró ninguna orden de compra con ID o folio "${idBuscado}".`);
        }
        return {
          fechaReferenciaRD: hoy.fechaStr,
          orden: formatearOrden(match),
        };
      }

      const filtradas = ordenes
        .filter((o) => {
          if (estadoFiltro && normalizarTexto(o.estado || "Borrador") !== normalizarTexto(estadoFiltro)) {
            return false;
          }
          const f = String(o.fecha || "");
          if (desde && (!f || f < desde)) return false;
          if (hasta && (!f || f > hasta)) return false;
          return true;
        })
        .sort((a, b) => {
          const cmpFolio = String(b.folio || "").localeCompare(String(a.folio || ""));
          if (cmpFolio !== 0) return cmpFolio;
          return String(b.fecha || "").localeCompare(String(a.fecha || ""));
        });

      const lista = filtradas.slice(0, limite).map(formatearOrden);
      return {
        fechaReferenciaRD: hoy.fechaStr,
        filtrosAplicados: { estado: estadoFiltro || null, desde, hasta, limite },
        totalCoincidencias: filtradas.length,
        devueltos: lista.length,
        hayMas: filtradas.length > limite,
        ordenes: lista,
      };
    }

    if (name === "editar_movimiento") {
      // Rechazo explícito si intenta tocar monto, fecha, cuenta u otro campo financiero protegido
      const camposProhibidosRecibidos = Object.keys(args).filter((k) =>
        CAMPOS_PROHIBIDOS_EDITAR_MOV.has(String(k).toLowerCase())
      );
      if (camposProhibidosRecibidos.length > 0) {
        throw new Error(
          `No está permitido modificar el monto, la fecha ni la cuenta con editar_movimiento (campos rechazados: ${camposProhibidosRecibidos.join(", ")}). Solo se puede editar la descripción y/o la categoría.`
        );
      }

      const id = sanitizeText(args.id, 120);
      if (!id || !isSafeFirestoreKey(id)) {
        throw new Error("Debes proporcionar un ID de movimiento válido.");
      }

      const tieneDescripcion = args.descripcion !== undefined && args.descripcion !== null;
      const tieneCategoria = args.categoria !== undefined && args.categoria !== null;
      if (!tieneDescripcion && !tieneCategoria) {
        throw new Error("Debes indicar al menos una 'descripcion' nueva o una 'categoria' nueva para editar el movimiento.");
      }

      const movRef = db.collection("movimientos").doc(id);
      const movSnap = await movRef.get();
      if (!movSnap.exists) {
        throw new Error(`No se encontró ningún movimiento con el ID "${id}".`);
      }

      const movActual = movSnap.data() || {};
      const docOwnerEmail = movActual.ownerEmail || movActual.email || null;
      if (docOwnerEmail && String(docOwnerEmail).trim().toLowerCase() !== subjectEmail) {
        throw new Error("No tienes permiso para editar este movimiento.");
      }

      const patch = { updatedAt: FieldValue.serverTimestamp() };
      let nuevaDescripcion = movActual.description || "";
      let nuevaCategoria = movActual.category || "";

      if (tieneDescripcion) {
        const descLimpia = sanitizeText(args.descripcion, 240);
        if (!descLimpia) {
          throw new Error("La descripción nueva no puede estar vacía.");
        }
        nuevaDescripcion = descLimpia;
        patch.description = descLimpia;
      }

      if (tieneCategoria) {
        const catRaw = sanitizeText(args.categoria, 80);
        if (!catRaw) {
          throw new Error("La categoría nueva no puede estar vacía.");
        }
        const categoriasGasto = await getAll("categoriasGasto");
        const mapaValidas = new Map();
        for (const baseCat of CATEGORIAS_BASE_SMARTFINANCE) {
          mapaValidas.set(normalizarTexto(baseCat), baseCat);
        }
        for (const c of categoriasGasto) {
          if (c?.nombre) {
            mapaValidas.set(normalizarTexto(c.nombre), c.nombre);
          }
        }
        const catResuelta = mapaValidas.get(normalizarTexto(catRaw));
        if (!catResuelta) {
          const disponibles = Array.from(new Set(mapaValidas.values())).sort((a, b) => a.localeCompare(b, "es"));
          throw new Error(
            `La categoría "${catRaw}" no existe en SmartFinance. Categorías válidas: ${disponibles.slice(0, 25).join(", ")}.`
          );
        }
        nuevaCategoria = catResuelta;
        patch.category = catResuelta;
      }

      await movRef.set(patch, { merge: true });

      const resumenLog = `Editado mov ${id}: "${movActual.description || ""}" -> "${nuevaDescripcion}" (${movActual.category || ""} -> ${nuevaCategoria})`;
      await registrarAuditoriaMcp("editar_movimiento", resumenLog);

      return {
        ok: true,
        id,
        anterior: {
          descripcion: movActual.description || "",
          categoria: movActual.category || "",
        },
        nuevo: {
          descripcion: nuevaDescripcion,
          categoria: nuevaCategoria,
        },
        sinCambios: {
          monto: Number(movActual.amount) || 0,
          fecha: movActual.date || null,
          cuenta: movActual.cuentaOrigenNombre || movActual.cuentaNombre || null,
          metodoPago: movActual.metodoPago || null,
        },
      };
    }

    if (name === "crear_orden_compra") {
      if (!Array.isArray(args.productos) || args.productos.length === 0) {
        throw new Error("Debes enviar al menos un producto en 'productos' con productoId y cantidad.");
      }
      if (args.productos.length > 50) {
        throw new Error("Una orden de compra no puede exceder 50 líneas de productos.");
      }

      const fechaPlaneada = args.fechaPlaneada ? String(args.fechaPlaneada).trim() : null;
      if (fechaPlaneada && !isValidYmd(fechaPlaneada)) {
        throw new Error("El campo 'fechaPlaneada' debe tener formato YYYY-MM-DD.");
      }

      // Agrupar cantidades por productoId manteniendo el orden
      const solicitadosMap = new Map();
      for (const linea of args.productos) {
        const pid = sanitizeText(linea?.productoId, 120);
        if (!pid || !isSafeFirestoreKey(pid)) {
          throw new Error(`ID de producto inválido: "${String(linea?.productoId || "")}".`);
        }
        const cant = typeof linea?.cantidad === "number" ? linea.cantidad : Number(linea?.cantidad);
        if (!Number.isFinite(cant) || cant <= 0 || cant > 10000) {
          throw new Error(`Cantidad inválida para el producto "${pid}". Debe ser mayor que 0 y hasta 10,000.`);
        }
        solicitadosMap.set(pid, Math.round(((solicitadosMap.get(pid) || 0) + cant) * 1000) / 1000);
      }

      const catalogo = await getAll("productos");
      const catalogoPorId = new Map(catalogo.map((p) => [p.id, p]));

      const noEncontrados = [];
      const inactivos = [];
      const sinPrecio = [];
      const itemsGuardar = [];
      const itemsConSubtotal = [];
      let proveedorInferidoId = null;
      let proveedorInferidoNombre = "";

      for (const [pid, cantidad] of solicitadosMap.entries()) {
        const prod = catalogoPorId.get(pid);
        if (!prod) {
          noEncontrados.push(pid);
          continue;
        }
        if (prod.activo === false) {
          inactivos.push({ id: prod.id, nombre: prod.name || prod.id });
          continue;
        }
        const precioNum = prod.price != null ? Number(prod.price) : NaN;
        if (!Number.isFinite(precioNum) || precioNum <= 0) {
          sinPrecio.push({ id: prod.id, nombre: prod.name || prod.id });
          continue;
        }
        const precioUnitario = Math.round(precioNum * 100) / 100;
        const subtotal = Math.round(cantidad * precioUnitario * 100) / 100;
        if (!proveedorInferidoId && prod.entidadId) proveedorInferidoId = prod.entidadId;
        if (!proveedorInferidoNombre && (prod.entidadName || prod.tienda)) {
          proveedorInferidoNombre = prod.entidadName || prod.tienda;
        }
        itemsGuardar.push({
          productId: prod.id,
          productName: prod.name || "",
          cantidad,
          precioUnitario,
        });
        itemsConSubtotal.push({
          productoId: prod.id,
          nombre: prod.name || "",
          unidad: prod.unit || "unidad",
          cantidad,
          precioUnitario,
          subtotal,
          subtotalFormateado: fmtRD(subtotal),
        });
      }

      if (noEncontrados.length > 0 || inactivos.length > 0 || sinPrecio.length > 0) {
        const partes = [];
        if (noEncontrados.length > 0) {
          partes.push(`Productos no encontrados en el catálogo: ${noEncontrados.join(", ")}`);
        }
        if (inactivos.length > 0) {
          partes.push(
            `Productos inactivos (reactívalos antes de usarlos en órdenes nuevas): ${inactivos.map((x) => `${x.nombre} (${x.id})`).join(", ")}`
          );
        }
        if (sinPrecio.length > 0) {
          partes.push(
            `Productos sin precio válido registrado: ${sinPrecio.map((x) => `${x.nombre} (${x.id})`).join(", ")}`
          );
        }
        throw new Error(`No se creó la orden de compra porque hay problemas en el catálogo. ${partes.join(". ")}.`);
      }

      // Generar folio atómico OC00001 usando config/contadorOC (mismo formato que la app)
      const contadorRef = db.collection("config").doc("contadorOC");
      let numeroFolio = 1;
      if (typeof db.runTransaction === "function") {
        numeroFolio = await db.runTransaction(async (tx) => {
          const snap = await tx.get(contadorRef);
          const actual = snap.exists ? Number(snap.data()?.ultimo) || 0 : 0;
          const siguiente = actual + 1;
          tx.set(contadorRef, { ultimo: siguiente });
          return siguiente;
        });
      } else {
        const snap = await contadorRef.get();
        const actual = snap.exists ? Number(snap.data()?.ultimo) || 0 : 0;
        numeroFolio = actual + 1;
        await contadorRef.set({ ultimo: numeroFolio });
      }
      const folio = `OC${String(numeroFolio).padStart(5, "0")}`;

      const total = Math.round(itemsConSubtotal.reduce((acc, it) => acc + it.subtotal, 0) * 100) / 100;
      const proveedorNombre = sanitizeText(args.proveedorNombre, 120) || proveedorInferidoNombre || "";
      const notas = sanitizeText(args.notas, 400);
      const categoriaGasto = sanitizeText(args.categoriaGasto, 80) || null;

      const docRef = await db.collection("ordenesCompra").add({
        folio,
        fecha: hoy.fechaStr,
        estado: "Borrador",
        modalidad: null,
        proveedorId: proveedorInferidoId || null,
        proveedorNombre,
        items: itemsGuardar,
        notas,
        categoriaGasto,
        fechaPlaneada,
        origen: "mcp-claude",
        createdAt: FieldValue.serverTimestamp(),
      });

      await registrarAuditoriaMcp("crear_orden_compra", `Orden ${folio} (Borrador): ${itemsGuardar.length} producto(s), ${fmtRD(total)}`);

      return {
        ok: true,
        id: docRef.id,
        folio,
        estado: "Borrador",
        fecha: hoy.fechaStr,
        proveedorNombre: proveedorNombre || null,
        fechaPlaneada,
        notas: notas || null,
        items: itemsConSubtotal,
        total,
        totalFormateado: fmtRD(total),
        afectaGastosOCuentas: false,
      };
    }

    if (name === "editar_orden_compra") {
      // Rechazar explícitamente cualquier intento de modificar campos inmutables
      const camposProhibidos = Object.keys(args).filter((k) =>
        CAMPOS_PROHIBIDOS_EDITAR_OC.has(String(k).toLowerCase())
      );
      if (camposProhibidos.length > 0) {
        throw new Error(
          `No está permitido modificar los campos inmutables de la orden (${camposProhibidos.join(", ")}). Nunca se cambia el folio, la fecha de creación, el estado ni la modalidad.`
        );
      }

      const idBuscado = sanitizeText(args.id, 120);
      if (!idBuscado || !isSafeFirestoreKey(idBuscado)) {
        throw new Error("Debes proporcionar un ID de documento o folio válido para la orden de compra (por ejemplo OC00015).");
      }

      // Validar tipos de listas
      if (args.agregar !== undefined && !Array.isArray(args.agregar)) {
        throw new Error("El parámetro 'agregar' debe ser una lista de productos con productoId y cantidad.");
      }
      if (args.cambiarCantidad !== undefined && !Array.isArray(args.cambiarCantidad)) {
        throw new Error("El parámetro 'cambiarCantidad' debe ser una lista de productos con productoId y cantidad.");
      }
      if (args.quitar !== undefined && !Array.isArray(args.quitar)) {
        throw new Error("El parámetro 'quitar' debe ser una lista de IDs de productos (productoId).");
      }

      const rawAgregar = args.agregar || [];
      const rawCambiar = args.cambiarCantidad || [];
      const rawQuitar = args.quitar || [];

      if (rawAgregar.length > 50 || rawCambiar.length > 50 || rawQuitar.length > 50) {
        throw new Error("Cada lista de cambios (agregar, cambiarCantidad o quitar) admite un máximo de 50 productos.");
      }

      const tieneProveedor = args.proveedorNombre !== undefined;
      const tieneFechaPlaneada = args.fechaPlaneada !== undefined;
      const tieneCategoriaGasto = args.categoriaGasto !== undefined;
      const tieneNotas = args.notas !== undefined;
      const hayCambiosItems = rawAgregar.length > 0 || rawCambiar.length > 0 || rawQuitar.length > 0;

      if (!hayCambiosItems && !tieneProveedor && !tieneFechaPlaneada && !tieneCategoriaGasto && !tieneNotas) {
        throw new Error(
          "Debes indicar al menos un cambio para editar la orden de compra (agregar, cambiarCantidad, quitar, proveedorNombre, fechaPlaneada, categoriaGasto o notas)."
        );
      }

      // Validar metadatos opcionales
      if (tieneProveedor && args.proveedorNombre !== null && typeof args.proveedorNombre !== "string") {
        throw new Error("El campo 'proveedorNombre' debe ser texto.");
      }
      if (tieneFechaPlaneada && args.fechaPlaneada !== null && typeof args.fechaPlaneada !== "string") {
        throw new Error("El campo 'fechaPlaneada' debe ser texto en formato YYYY-MM-DD.");
      }
      if (tieneCategoriaGasto && args.categoriaGasto !== null && typeof args.categoriaGasto !== "string") {
        throw new Error("El campo 'categoriaGasto' debe ser texto.");
      }
      if (tieneNotas && args.notas !== null && typeof args.notas !== "string") {
        throw new Error("El campo 'notas' debe ser texto.");
      }

      let nuevaFechaPlaneada = undefined;
      if (tieneFechaPlaneada) {
        if (args.fechaPlaneada === null || args.fechaPlaneada.trim() === "") {
          nuevaFechaPlaneada = null;
        } else {
          const fp = args.fechaPlaneada.trim();
          if (!isValidYmd(fp)) {
            throw new Error("El campo 'fechaPlaneada' debe tener formato YYYY-MM-DD.");
          }
          nuevaFechaPlaneada = fp;
        }
      }
      const nuevoProveedorNombre = tieneProveedor ? sanitizeText(args.proveedorNombre || "", 120) : undefined;
      const nuevaCategoriaGasto = tieneCategoriaGasto
        ? sanitizeText(args.categoriaGasto || "", 80) || null
        : undefined;
      const nuevasNotas = tieneNotas ? sanitizeText(args.notas || "", 400) : undefined;

      // Validar y normalizar cada lista de productos
      const agregarMap = new Map(); // productoId -> cantidad acumulada
      for (const linea of rawAgregar) {
        if (!linea || typeof linea !== "object") {
          throw new Error("Cada elemento de 'agregar' debe ser un objeto con productoId y cantidad.");
        }
        const pid = sanitizeText(linea.productoId, 120);
        if (!pid || !isSafeFirestoreKey(pid)) {
          throw new Error(`ID de producto inválido en 'agregar': "${String(linea.productoId ?? "")}".`);
        }
        const cant = typeof linea.cantidad === "number" ? linea.cantidad : Number(linea.cantidad);
        if (!Number.isFinite(cant) || cant <= 0 || cant > 10000) {
          throw new Error(`Cantidad inválida en 'agregar' para "${pid}". Debe ser mayor que 0 y hasta 10,000.`);
        }
        agregarMap.set(pid, Math.round(((agregarMap.get(pid) || 0) + cant) * 1000) / 1000);
      }

      const cambiarMap = new Map(); // productoId -> nuevaCantidad
      for (const linea of rawCambiar) {
        if (!linea || typeof linea !== "object") {
          throw new Error("Cada elemento de 'cambiarCantidad' debe ser un objeto con productoId y cantidad.");
        }
        const pid = sanitizeText(linea.productoId, 120);
        if (!pid || !isSafeFirestoreKey(pid)) {
          throw new Error(`ID de producto inválido en 'cambiarCantidad': "${String(linea.productoId ?? "")}".`);
        }
        const cant = typeof linea.cantidad === "number" ? linea.cantidad : Number(linea.cantidad);
        if (!Number.isFinite(cant) || cant <= 0 || cant > 10000) {
          throw new Error(
            `Cantidad inválida en 'cambiarCantidad' para "${pid}". Debe ser mayor que 0 y hasta 10,000 (usa 'quitar' para eliminar un producto).`
          );
        }
        if (cambiarMap.has(pid)) {
          throw new Error(
            `El producto "${pid}" aparece repetido en 'cambiarCantidad'. Indícalo una sola vez con la cantidad nueva.`
          );
        }
        cambiarMap.set(pid, Math.round(cant * 1000) / 1000);
      }

      const quitarSet = new Set();
      for (const rawPid of rawQuitar) {
        if (typeof rawPid !== "string") {
          throw new Error("Cada elemento de 'quitar' debe ser un string con el productoId.");
        }
        const pid = sanitizeText(rawPid, 120);
        if (!pid || !isSafeFirestoreKey(pid)) {
          throw new Error(`ID de producto inválido en 'quitar': "${String(rawPid ?? "")}".`);
        }
        quitarSet.add(pid);
      }

      // Rechazar si un mismo producto aparece en más de una lista
      const idsTodos = new Set([...agregarMap.keys(), ...cambiarMap.keys(), ...quitarSet]);
      const conflictos = [];
      for (const pid of idsTodos) {
        const listas = [];
        if (agregarMap.has(pid)) listas.push("agregar");
        if (cambiarMap.has(pid)) listas.push("cambiarCantidad");
        if (quitarSet.has(pid)) listas.push("quitar");
        if (listas.length > 1) {
          conflictos.push(`${pid} (${listas.join(" y ")})`);
        }
      }
      if (conflictos.length > 0) {
        throw new Error(
          `No puedes incluir el mismo producto en más de una lista a la vez: ${conflictos.join(", ")}.`
        );
      }

      // Resolver el documento de orden por ID o por folio (solo lectura)
      let ordenDocId = null;
      const directSnap = await db.collection("ordenesCompra").doc(idBuscado).get();
      if (directSnap.exists) {
        ordenDocId = directSnap.id;
      } else {
        const ordenes = await getAll("ordenesCompra");
        const idNorm = normalizarTexto(idBuscado);
        const match = ordenes.find(
          (o) => o.id === idBuscado || (o.folio && normalizarTexto(o.folio) === idNorm)
        );
        if (match) ordenDocId = match.id;
      }

      if (!ordenDocId) {
        throw new Error(`No se encontró ninguna orden de compra con ID o folio "${idBuscado}".`);
      }

      // Consultar movimientos existentes para detectar si la orden ya tiene un gasto registrado
      const movimientos = await getAll("movimientos");
      const ordenRef = db.collection("ordenesCompra").doc(ordenDocId);

      const formatearItemsOc = (rawItems) => {
        const itemsDetalle = (Array.isArray(rawItems) ? rawItems : []).map((it) => {
          const cantidad = Number(it.cantidad) || 0;
          const precioUnitario =
            it.precioUnitario != null && Number.isFinite(Number(it.precioUnitario))
              ? Math.round(Number(it.precioUnitario) * 100) / 100
              : null;
          const subtotal = precioUnitario != null ? Math.round(cantidad * precioUnitario * 100) / 100 : null;
          return {
            productoId: it.productId || it.productoId || null,
            nombre: it.productName || it.nombre || "",
            cantidad,
            precioUnitario,
            subtotal,
            subtotalFormateado: subtotal != null ? fmtRD(subtotal) : null,
          };
        });
        const total = Math.round(
          itemsDetalle.reduce((acc, it) => acc + (it.subtotal != null ? it.subtotal : 0), 0) * 100
        ) / 100;
        return { itemsDetalle, total };
      };

      const resultadoTx = await db.runTransaction(async (tx) => {
        const ordenSnap = await tx.get(ordenRef);
        if (!ordenSnap.exists) {
          throw new Error(`No se encontró ninguna orden de compra con ID o folio "${idBuscado}".`);
        }

        const ordenActual = ordenSnap.data() || {};
        const docOwnerEmail = ordenActual.ownerEmail || ordenActual.email || null;
        if (docOwnerEmail && String(docOwnerEmail).trim().toLowerCase() !== subjectEmail) {
          throw new Error("No tienes permiso para editar esta orden de compra.");
        }

        const folio = ordenActual.folio || null;
        const estadoActual = ordenActual.estado || "Borrador";
        if (!ESTADOS_EDITABLES_OC.has(normalizarTexto(estadoActual))) {
          throw new Error(
            `No se puede editar la orden ${folio || ordenDocId} porque su estado actual es "${estadoActual}". Solo se pueden editar órdenes en estado "Borrador" o "Compra presencial".`
          );
        }

        // Verificar que la orden no tenga ya un gasto o movimiento registrado
        const movIdEnOrden = ordenActual.movimientoId || ordenActual.gastoId || null;
        const tieneListaMovsEnOrden =
          Array.isArray(ordenActual.movimientoIds) && ordenActual.movimientoIds.length > 0;
        const folioRegex = folio ? new RegExp(`(?:^|[^A-Z0-9])${escapeRegExp(folio)}(?:$|[^A-Z0-9])`, "i") : null;
        const movVinculado = (movimientos || []).find((m) => {
          if (!m) return false;
          if (movIdEnOrden && m.id === movIdEnOrden) return true;
          if (m.ordenCompraId && m.ordenCompraId === ordenDocId) return true;
          if (m.ordenId && m.ordenId === ordenDocId) return true;
          if (folio && m.ordenFolio && normalizarTexto(m.ordenFolio) === normalizarTexto(folio)) return true;
          if (folioRegex && m.type === "Gasto") {
            const textoMov = `${m.description || ""} ${m.notes || ""}`;
            if (folioRegex.test(textoMov)) return true;
          }
          return false;
        });

        if (movIdEnOrden || tieneListaMovsEnOrden || movVinculado) {
          const refMov = movIdEnOrden || movVinculado?.id || ordenActual.movimientoIds?.[0] || "registrado";
          throw new Error(
            `No se puede editar la orden ${folio || ordenDocId} porque ya tiene un gasto o movimiento registrado (${refMov}). Editarla dejaría el total de la orden distinto al gasto.`
          );
        }

        // Leer los productos solicitados en 'agregar' dentro de la misma transacción (antes de cualquier escritura)
        const productosCatalogoMap = new Map();
        const noEncontrados = [];
        const inactivos = [];
        const sinPrecio = [];

        for (const pid of agregarMap.keys()) {
          const prodSnap = await tx.get(db.collection("productos").doc(pid));
          if (!prodSnap.exists) {
            noEncontrados.push(pid);
            continue;
          }
          const prod = { id: prodSnap.id, ...(prodSnap.data() || {}) };
          if (prod.activo === false) {
            inactivos.push({ id: prod.id, nombre: prod.name || prod.id });
            continue;
          }
          const precioNum = prod.price != null ? Number(prod.price) : NaN;
          if (!Number.isFinite(precioNum) || precioNum <= 0) {
            sinPrecio.push({ id: prod.id, nombre: prod.name || prod.id });
            continue;
          }
          productosCatalogoMap.set(pid, {
            ...prod,
            precioUnitarioCatalogo: Math.round(precioNum * 100) / 100,
          });
        }

        if (noEncontrados.length > 0 || inactivos.length > 0 || sinPrecio.length > 0) {
          const partes = [];
          if (noEncontrados.length > 0) {
            partes.push(`Productos no encontrados en el catálogo: ${noEncontrados.join(", ")}`);
          }
          if (inactivos.length > 0) {
            partes.push(
              `Productos inactivos (reactívalos antes de agregarlos): ${inactivos.map((x) => `${x.nombre} (${x.id})`).join(", ")}`
            );
          }
          if (sinPrecio.length > 0) {
            partes.push(
              `Productos sin precio válido registrado: ${sinPrecio.map((x) => `${x.nombre} (${x.id})`).join(", ")}`
            );
          }
          throw new Error(
            `No se aplicó ningún cambio en la orden ${folio || ordenDocId} porque hay problemas en el catálogo. ${partes.join(". ")}.`
          );
        }

        const itemsOriginales = Array.isArray(ordenActual.items) ? ordenActual.items : [];
        const idsEnOrden = new Set(
          itemsOriginales.map((it) => it?.productId || it?.productoId).filter(Boolean)
        );

        // Validar que cambiarCantidad y quitar solo apunten a productos presentes en la orden
        const faltanEnOrdenCambiar = [...cambiarMap.keys()].filter((pid) => !idsEnOrden.has(pid));
        const faltanEnOrdenQuitar = [...quitarSet].filter((pid) => !idsEnOrden.has(pid));
        if (faltanEnOrdenCambiar.length > 0 || faltanEnOrdenQuitar.length > 0) {
          const detalles = [];
          if (faltanEnOrdenCambiar.length > 0) {
            detalles.push(`no encontrados en la orden para cambiar cantidad: ${faltanEnOrdenCambiar.join(", ")}`);
          }
          if (faltanEnOrdenQuitar.length > 0) {
            detalles.push(`no encontrados en la orden para quitar: ${faltanEnOrdenQuitar.join(", ")}`);
          }
          throw new Error(
            `No se aplicó ningún cambio en la orden ${folio || ordenDocId} (${detalles.join("; ")}).`
          );
        }

        const antes = formatearItemsOc(itemsOriginales);

        // Aplicar cambios sobre una copia limpia, conservando precios originales y campos extra (ej. comprado)
        let nuevosItems = itemsOriginales.map((it) => ({ ...it }));

        if (quitarSet.size > 0) {
          nuevosItems = nuevosItems.filter((it) => {
            const itId = it?.productId || it?.productoId;
            return !quitarSet.has(itId);
          });
        }

        if (cambiarMap.size > 0) {
          nuevosItems = nuevosItems.map((it) => {
            const itId = it?.productId || it?.productoId;
            if (itId && cambiarMap.has(itId)) {
              return { ...it, cantidad: cambiarMap.get(itId) };
            }
            return it;
          });
        }

        if (agregarMap.size > 0) {
          for (const [pid, cantAgregar] of agregarMap.entries()) {
            const prod = productosCatalogoMap.get(pid);
            const idx = nuevosItems.findIndex((it) => (it?.productId || it?.productoId) === pid);
            if (idx >= 0) {
              const existente = nuevosItems[idx];
              const nuevaCantidad = Math.round(((Number(existente.cantidad) || 0) + cantAgregar) * 1000) / 1000;
              // Conserva el precio que ya tenía en la orden; solo usa el del catálogo si no tenía precio previo
              const precioConservado =
                existente.precioUnitario != null && Number.isFinite(Number(existente.precioUnitario))
                  ? Number(existente.precioUnitario)
                  : prod.precioUnitarioCatalogo;
              nuevosItems[idx] = {
                ...existente,
                productId: existente.productId || pid,
                productName: existente.productName || prod.name || "",
                cantidad: nuevaCantidad,
                precioUnitario: precioConservado,
              };
            } else {
              nuevosItems.push({
                productId: prod.id,
                productName: prod.name || "",
                cantidad: cantAgregar,
                precioUnitario: prod.precioUnitarioCatalogo,
              });
            }
          }
        }

        if (nuevosItems.length === 0) {
          throw new Error(
            `No se aplicó ningún cambio: la orden ${folio || ordenDocId} no puede quedar sin productos.`
          );
        }
        if (nuevosItems.length > 100) {
          throw new Error("La orden de compra no puede superar 100 líneas de productos.");
        }

        const despues = formatearItemsOc(nuevosItems);

        // Construir únicamente los campos permitidos para la actualización atómica
        const patch = {
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (hayCambiosItems) {
          patch.items = nuevosItems;
        }
        if (tieneProveedor) {
          patch.proveedorNombre = nuevoProveedorNombre;
        }
        if (tieneFechaPlaneada) {
          patch.fechaPlaneada = nuevaFechaPlaneada;
        }
        if (tieneCategoriaGasto) {
          patch.categoriaGasto = nuevaCategoriaGasto;
        }
        if (tieneNotas) {
          patch.notas = nuevasNotas;
        }

        tx.set(ordenRef, patch, { merge: true });

        return {
          id: ordenDocId,
          folio,
          estado: estadoActual,
          modalidad: ordenActual.modalidad ?? null,
          fecha: ordenActual.fecha || null,
          proveedorNombre: tieneProveedor ? nuevoProveedorNombre : ordenActual.proveedorNombre || "",
          fechaPlaneada: tieneFechaPlaneada ? nuevaFechaPlaneada : ordenActual.fechaPlaneada || null,
          categoriaGasto: tieneCategoriaGasto ? nuevaCategoriaGasto : ordenActual.categoriaGasto || null,
          notas: tieneNotas ? nuevasNotas : ordenActual.notas || "",
          antes,
          despues,
        };
      });

      await registrarAuditoriaMcp(
        "editar_orden_compra",
        `Editada orden ${resultadoTx.folio || resultadoTx.id} (${resultadoTx.estado}): ${resultadoTx.despues.itemsDetalle.length} producto(s), ${fmtRD(resultadoTx.antes.total)} -> ${fmtRD(resultadoTx.despues.total)}`
      );

      return {
        ok: true,
        id: resultadoTx.id,
        folio: resultadoTx.folio,
        estado: resultadoTx.estado,
        modalidad: resultadoTx.modalidad,
        fecha: resultadoTx.fecha,
        proveedorNombre: resultadoTx.proveedorNombre || null,
        fechaPlaneada: resultadoTx.fechaPlaneada,
        categoriaGasto: resultadoTx.categoriaGasto,
        notas: resultadoTx.notas || null,
        cantidadProductosAntes: resultadoTx.antes.itemsDetalle.length,
        cantidadProductosDespues: resultadoTx.despues.itemsDetalle.length,
        productosAntes: resultadoTx.antes.itemsDetalle,
        productosDespues: resultadoTx.despues.itemsDetalle,
        totalAnterior: resultadoTx.antes.total,
        totalAnteriorFormateado: fmtRD(resultadoTx.antes.total),
        totalNuevo: resultadoTx.despues.total,
        totalNuevoFormateado: fmtRD(resultadoTx.despues.total),
        afectaGastosOCuentasOExistencias: false,
      };
    }

    if (name === "registrar_producto_catalogo") {
      if (typeof args.nombre !== "string") {
        throw new Error("El campo 'nombre' es obligatorio y debe ser texto.");
      }
      const nombre = sanitizeText(args.nombre, 160);
      if (!nombre) {
        throw new Error("Debes indicar un nombre válido para el producto.");
      }

      const precio = parsePositiveAmount(args.precio, "precio");

      if (typeof args.categoria !== "string") {
        throw new Error("El campo 'categoria' es obligatorio y debe ser texto.");
      }

      if (args.unidad !== undefined && args.unidad !== null && typeof args.unidad !== "string") {
        throw new Error("El campo 'unidad' debe ser texto.");
      }
      if (args.proveedorNombre !== undefined && args.proveedorNombre !== null && typeof args.proveedorNombre !== "string") {
        throw new Error("El campo 'proveedorNombre' debe ser texto.");
      }
      if (args.codigoBarras !== undefined && args.codigoBarras !== null && typeof args.codigoBarras !== "string") {
        throw new Error("El campo 'codigoBarras' debe ser texto.");
      }
      if (args.urlReferencia !== undefined && args.urlReferencia !== null && typeof args.urlReferencia !== "string") {
        throw new Error("El campo 'urlReferencia' debe ser texto.");
      }
      if (args.imagenUrl !== undefined && args.imagenUrl !== null && typeof args.imagenUrl !== "string") {
        throw new Error("El campo 'imagenUrl' debe ser texto.");
      }
      if (args.permitirSimilar !== undefined && typeof args.permitirSimilar !== "boolean") {
        throw new Error("El campo 'permitirSimilar' debe ser true o false.");
      }

      const unidad = sanitizeText(args.unidad || "", 40) || "unidad";
      const codigoBarras = sanitizeText(args.codigoBarras || "", 80) || null;
      const rawUrlReferencia = args.urlReferencia ? String(args.urlReferencia).trim() : "";
      const urlReferencia = rawUrlReferencia ? validarUrlHttpsBasica(rawUrlReferencia, "urlReferencia") : null;
      const rawImagenUrl = args.imagenUrl ? String(args.imagenUrl).trim() : "";
      const permitirSimilar = args.permitirSimilar === true;

      const [productosExistentes, entidades] = await Promise.all([getAll("productos"), getAll("entidades")]);
      const { categoria } = resolverCategoriaCatalogo(args.categoria, productosExistentes);
      const provInfo = resolverProveedorEntidad(args.proveedorNombre || "", entidades);

      const dup = buscarDuplicadosYSimilaresCatalogo({
        nombre,
        proveedorNombre: provInfo.entidadName || provInfo.tienda || "",
        entidadId: provInfo.entidadId,
        codigoBarras,
        productos: productosExistentes,
      });

      if (dup.tipo === "exacto") {
        const existenteFmt = formatearProductoCatalogo(dup.existente, hoy.fechaStr);
        const razon =
          dup.motivo === "codigo_barras"
            ? `ya existe un producto con el mismo código de barras (${codigoBarras})`
            : `ya existe un producto con el mismo nombre y proveedor`;
        throw new McpStructuredError(
          `No se registró "${nombre}" porque ${razon}: "${existenteFmt.nombre}" (ID: ${existenteFmt.id}).`,
          {
            codigo: "producto_duplicado",
            motivo: dup.motivo,
            productoExistente: existenteFmt,
          }
        );
      }

      if (dup.tipo === "similar" && !permitirSimilar) {
        const similaresFmt = dup.similares.map((s) => formatearProductoCatalogo(s, hoy.fechaStr));
        return {
          ok: false,
          guardado: false,
          requierePermitirSimilar: true,
          mensaje: `Se encontraron ${similaresFmt.length} producto(s) parecido(s) a "${nombre}". Revisa si ya existe; si es un producto distinto, vuelve a llamar a registrar_producto_catalogo con permitirSimilar: true.`,
          productosSimilares: similaresFmt,
        };
      }

      const payloadNuevo = {
        name: nombre,
        category: categoria,
        unit: unidad,
        price: precio,
        imageUrl: null,
        codigoBarras,
        urlReferencia,
        proteinaPor100g: null,
        tienda: provInfo.tienda,
        entidadId: provInfo.entidadId,
        entidadName: provInfo.entidadName,
        seguimiento: false,
        pedidoAutomatico: false,
        activo: true,
        origen: "mcp-claude",
        updatedAt: FieldValue.serverTimestamp(),
      };

      const docRef = await db.collection("productos").add(payloadNuevo);
      let imageUrlFinal = null;
      let imagenFuente = null;
      let avisoImagen = null;

      if (rawImagenUrl || urlReferencia) {
        try {
          const imgRes = await descargarYGuardarImagenProducto({
            bucket,
            productId: docRef.id,
            imagenUrl: rawImagenUrl || null,
            urlReferencia: rawImagenUrl ? null : urlReferencia,
            ...imageDeps,
          });
          if (imgRes?.imageUrl) {
            imageUrlFinal = imgRes.imageUrl;
            imagenFuente = imgRes.fuente || null;
            await db.collection("productos").doc(docRef.id).set(
              {
                imageUrl: imageUrlFinal,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          }
        } catch (imgErr) {
          avisoImagen = `El producto se guardó sin imagen: ${imgErr?.message || "no se pudo descargar o procesar la imagen."}`;
        }
      }

      const productoFinal = formatearProductoCatalogo(
        { id: docRef.id, ...payloadNuevo, imageUrl: imageUrlFinal },
        hoy.fechaStr
      );

      await registrarAuditoriaMcp(
        "registrar_producto_catalogo",
        `Registrado producto "${nombre}" (${categoria}, ${fmtRD(precio)})${imageUrlFinal ? " con imagen" : ""}`
      );

      return {
        ok: true,
        guardado: true,
        producto: productoFinal,
        imagenFuente,
        avisoImagen,
        avisoProveedor: provInfo.avisoProveedor,
        afectaOrdenesGastosOCuentas: false,
      };
    }

    if (name === "editar_producto_catalogo") {
      const camposProhibidos = Object.keys(args).filter((k) =>
        CAMPOS_PROHIBIDOS_EDITAR_PROD.has(String(k).toLowerCase())
      );
      if (camposProhibidos.length > 0) {
        throw new Error(
          `No está permitido modificar inventario, pedido automático ni estado desde editar_producto_catalogo (campos rechazados: ${camposProhibidos.join(", ")}). Usa cambiar_estado_producto_catalogo para activar/desactivar.`
        );
      }

      const id = sanitizeText(args.id, 120);
      if (!id || !isSafeFirestoreKey(id)) {
        throw new Error("Debes proporcionar un ID de producto válido.");
      }

      const tieneNombre = args.nombre !== undefined;
      const tienePrecio = args.precio !== undefined;
      const tieneCategoria = args.categoria !== undefined;
      const tieneUnidad = args.unidad !== undefined;
      const tieneProveedor = args.proveedorNombre !== undefined;
      const tieneCodigoBarras = args.codigoBarras !== undefined;
      const tieneUrlReferencia = args.urlReferencia !== undefined;
      const tieneImagenUrl = args.imagenUrl !== undefined;

      if (
        !tieneNombre &&
        !tienePrecio &&
        !tieneCategoria &&
        !tieneUnidad &&
        !tieneProveedor &&
        !tieneCodigoBarras &&
        !tieneUrlReferencia &&
        !tieneImagenUrl
      ) {
        throw new Error(
          "Debes enviar al menos un campo para editar: nombre, precio, categoria, unidad, proveedorNombre, codigoBarras, urlReferencia o imagenUrl."
        );
      }

      if (tieneNombre && typeof args.nombre !== "string") throw new Error("El campo 'nombre' debe ser texto.");
      if (tieneCategoria && typeof args.categoria !== "string") throw new Error("El campo 'categoria' debe ser texto.");
      if (tieneUnidad && typeof args.unidad !== "string") throw new Error("El campo 'unidad' debe ser texto.");
      if (tieneProveedor && args.proveedorNombre !== null && typeof args.proveedorNombre !== "string") {
        throw new Error("El campo 'proveedorNombre' debe ser texto.");
      }
      if (tieneCodigoBarras && args.codigoBarras !== null && typeof args.codigoBarras !== "string") {
        throw new Error("El campo 'codigoBarras' debe ser texto.");
      }
      if (tieneUrlReferencia && args.urlReferencia !== null && typeof args.urlReferencia !== "string") {
        throw new Error("El campo 'urlReferencia' debe ser texto.");
      }
      if (tieneImagenUrl && typeof args.imagenUrl !== "string") {
        throw new Error("El campo 'imagenUrl' debe ser un enlace https válido.");
      }
      if (args.permitirSimilar !== undefined && typeof args.permitirSimilar !== "boolean") {
        throw new Error("El campo 'permitirSimilar' debe ser true o false.");
      }

      const prodRef = db.collection("productos").doc(id);
      const prodSnap = await prodRef.get();
      if (!prodSnap.exists) {
        throw new Error(`No se encontró ningún producto en el catálogo con el ID "${id}".`);
      }

      const prodActual = { id: prodSnap.id, ...(prodSnap.data() || {}) };
      const docOwnerEmail = prodActual.ownerEmail || prodActual.email || null;
      if (docOwnerEmail && String(docOwnerEmail).trim().toLowerCase() !== subjectEmail) {
        throw new Error("No tienes permiso para editar este producto.");
      }

      const [productosExistentes, entidades] = await Promise.all([
        getAll("productos"),
        tieneProveedor ? getAll("entidades") : Promise.resolve([]),
      ]);

      const patch = { updatedAt: FieldValue.serverTimestamp() };
      let nuevoNombre = prodActual.name || "";
      let nuevoPrecio = Number(prodActual.price) || 0;
      let nuevaCategoria = prodActual.category || null;
      let nuevaUnidad = prodActual.unit || "unidad";
      let nuevaEntidadId = prodActual.entidadId || null;
      let nuevaEntidadName = prodActual.entidadName || "";
      let nuevaTienda = prodActual.tienda || null;
      let nuevoCodigoBarras = prodActual.codigoBarras || null;
      let nuevaUrlReferencia = prodActual.urlReferencia || null;
      let avisoProveedor = null;

      if (tieneNombre) {
        const cleanNombre = sanitizeText(args.nombre, 160);
        if (!cleanNombre) throw new Error("El nombre nuevo del producto no puede estar vacío.");
        nuevoNombre = cleanNombre;
        patch.name = cleanNombre;
      }

      if (tienePrecio) {
        nuevoPrecio = parsePositiveAmount(args.precio, "precio");
        patch.price = nuevoPrecio;
      }

      if (tieneCategoria) {
        const { categoria } = resolverCategoriaCatalogo(args.categoria, productosExistentes);
        nuevaCategoria = categoria;
        patch.category = categoria;
      }

      if (tieneUnidad) {
        const cleanUnidad = sanitizeText(args.unidad, 40);
        if (!cleanUnidad) throw new Error("La unidad nueva no puede estar vacía.");
        nuevaUnidad = cleanUnidad;
        patch.unit = cleanUnidad;
      }

      if (tieneProveedor) {
        const provInfo = resolverProveedorEntidad(args.proveedorNombre || "", entidades);
        nuevaEntidadId = provInfo.entidadId;
        nuevaEntidadName = provInfo.entidadName;
        nuevaTienda = provInfo.tienda;
        avisoProveedor = provInfo.avisoProveedor;
        patch.entidadId = nuevaEntidadId;
        patch.entidadName = nuevaEntidadName;
        patch.tienda = nuevaTienda;
      }

      if (tieneCodigoBarras) {
        nuevoCodigoBarras = sanitizeText(args.codigoBarras || "", 80) || null;
        patch.codigoBarras = nuevoCodigoBarras;
      }

      if (tieneUrlReferencia) {
        const rawUrl = String(args.urlReferencia || "").trim();
        nuevaUrlReferencia = rawUrl ? validarUrlHttpsBasica(rawUrl, "urlReferencia") : null;
        patch.urlReferencia = nuevaUrlReferencia;
      }

      // Verificar duplicados y similares si cambió nombre, proveedor o código de barras
      if (tieneNombre || tieneProveedor || tieneCodigoBarras) {
        const dup = buscarDuplicadosYSimilaresCatalogo({
          nombre: nuevoNombre,
          proveedorNombre: nuevaEntidadName || nuevaTienda || "",
          entidadId: nuevaEntidadId,
          codigoBarras: nuevoCodigoBarras,
          productos: productosExistentes,
          excludeId: id,
        });

        if (dup.tipo === "exacto") {
          const existenteFmt = formatearProductoCatalogo(dup.existente, hoy.fechaStr);
          const razon =
            dup.motivo === "codigo_barras"
              ? `otro producto ya tiene ese código de barras (${nuevoCodigoBarras})`
              : `ya existe otro producto con el mismo nombre y proveedor`;
          throw new McpStructuredError(
            `No se guardó la edición porque ${razon}: "${existenteFmt.nombre}" (ID: ${existenteFmt.id}).`,
            {
              codigo: "producto_duplicado",
              motivo: dup.motivo,
              productoExistente: existenteFmt,
            }
          );
        }

        const cambioNombre =
          tieneNombre && normalizarNombreProducto(nuevoNombre) !== normalizarNombreProducto(prodActual.name || "");
        if (dup.tipo === "similar" && cambioNombre && args.permitirSimilar !== true) {
          const similaresFmt = dup.similares.map((s) => formatearProductoCatalogo(s, hoy.fechaStr));
          return {
            ok: false,
            guardado: false,
            requierePermitirSimilar: true,
            mensaje: `El nuevo nombre "${nuevoNombre}" se parece a ${similaresFmt.length} producto(s) existente(s). Envía permitirSimilar: true para confirmar la edición.`,
            productosSimilares: similaresFmt,
          };
        }
      }

      // Manejo de imagen al editar:
      // - imagenUrl siempre intenta poner/reemplazar; si falla, conserva la imagen anterior y avisa.
      // - urlReferencia SOLO busca imagen si el producto aún NO tiene imagen; si ya tiene, nunca la reemplaza.
      let nuevaImageUrl = prodActual.imageUrl || null;
      let imagenActualizada = false;
      let imagenFuente = null;
      let avisoImagen = null;
      const yaTieneImagen = Boolean(typeof prodActual.imageUrl === "string" && prodActual.imageUrl.trim());
      const rawImagenUrl = tieneImagenUrl ? String(args.imagenUrl || "").trim() : "";

      if (rawImagenUrl) {
        try {
          const imgRes = await descargarYGuardarImagenProducto({
            bucket,
            productId: id,
            imagenUrl: rawImagenUrl,
            urlReferencia: null,
            ...imageDeps,
          });
          if (imgRes?.imageUrl) {
            nuevaImageUrl = imgRes.imageUrl;
            patch.imageUrl = nuevaImageUrl;
            imagenActualizada = true;
            imagenFuente = imgRes.fuente || "imagenUrl";
          }
        } catch (imgErr) {
          avisoImagen = `No se pudo actualizar la imagen y se conservó la que ya tenía: ${imgErr?.message || "error al procesar la imagen."}`;
        }
      } else if (tieneUrlReferencia && nuevaUrlReferencia && !yaTieneImagen) {
        try {
          const imgRes = await descargarYGuardarImagenProducto({
            bucket,
            productId: id,
            imagenUrl: null,
            urlReferencia: nuevaUrlReferencia,
            ...imageDeps,
          });
          if (imgRes?.imageUrl) {
            nuevaImageUrl = imgRes.imageUrl;
            patch.imageUrl = nuevaImageUrl;
            imagenActualizada = true;
            imagenFuente = imgRes.fuente || null;
          }
        } catch (imgErr) {
          avisoImagen = `Se guardó el producto sin imagen (no se pudo extraer de urlReferencia): ${imgErr?.message || "sin foto clara."}`;
        }
      }

      await prodRef.set(patch, { merge: true });

      const anteriorFmt = formatearProductoCatalogo(prodActual, hoy.fechaStr);
      const nuevoFmt = formatearProductoCatalogo(
        {
          ...prodActual,
          name: nuevoNombre,
          price: nuevoPrecio,
          category: nuevaCategoria,
          unit: nuevaUnidad,
          entidadId: nuevaEntidadId,
          entidadName: nuevaEntidadName,
          tienda: nuevaTienda,
          codigoBarras: nuevoCodigoBarras,
          urlReferencia: nuevaUrlReferencia,
          imageUrl: nuevaImageUrl,
        },
        hoy.fechaStr
      );

      await registrarAuditoriaMcp(
        "editar_producto_catalogo",
        `Editado producto "${nuevoNombre}" (${id}): ${fmtRD(anteriorFmt.precio || 0)} -> ${fmtRD(nuevoFmt.precio || 0)}`
      );

      return {
        ok: true,
        guardado: true,
        anterior: anteriorFmt,
        nuevo: nuevoFmt,
        producto: nuevoFmt,
        imagenActualizada,
        imagenFuente,
        avisoImagen,
        avisoProveedor,
        ordenesAnterioresSinCambios: true,
      };
    }

    if (name === "cambiar_estado_producto_catalogo") {
      const id = sanitizeText(args.id, 120);
      if (!id || !isSafeFirestoreKey(id)) {
        throw new Error("Debes proporcionar un ID de producto válido.");
      }
      if (typeof args.activo !== "boolean") {
        throw new Error("El campo 'activo' es obligatorio y debe ser true o false.");
      }

      const prodRef = db.collection("productos").doc(id);
      const prodSnap = await prodRef.get();
      if (!prodSnap.exists) {
        throw new Error(`No se encontró ningún producto en el catálogo con el ID "${id}".`);
      }

      const prodActual = { id: prodSnap.id, ...(prodSnap.data() || {}) };
      const docOwnerEmail = prodActual.ownerEmail || prodActual.email || null;
      if (docOwnerEmail && String(docOwnerEmail).trim().toLowerCase() !== subjectEmail) {
        throw new Error("No tienes permiso para modificar el estado de este producto.");
      }

      const activoAnterior = prodActual.activo !== false;
      const activoNuevo = args.activo;

      if (!activoNuevo && prodActual.pedidoAutomatico === true) {
        throw new McpStructuredError(
          `No se desactivó "${prodActual.name || id}" porque tiene el pedido automático activado. Apaga primero el pedido automático desde la app SmartFinance y vuelve a intentarlo.`,
          {
            codigo: "pedido_automatico_activo",
            producto: formatearProductoCatalogo(prodActual, hoy.fechaStr),
          }
        );
      }

      await prodRef.set(
        {
          activo: activoNuevo,
          desactivadoAt: activoNuevo ? null : FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const productoActualizado = formatearProductoCatalogo(
        { ...prodActual, activo: activoNuevo },
        hoy.fechaStr
      );

      await registrarAuditoriaMcp(
        "cambiar_estado_producto_catalogo",
        `Producto "${prodActual.name || id}" marcado como ${activoNuevo ? "activo" : "inactivo"}`
      );

      return {
        ok: true,
        estadoAnterior: activoAnterior ? "activo" : "inactivo",
        estadoNuevo: activoNuevo ? "activo" : "inactivo",
        producto: productoActualizado,
        ordenesYMovimientosAnterioresSinCambios: true,
      };
    }

    if (name === "editar_prestamo") {
      const idQuery = typeof args.id === "string" ? args.id.trim() : "";
      if (!idQuery) {
        throw new Error("Debes indicar el 'id' o código del préstamo (ej. PT01).");
      }

      const CAMPOS_PERMITIDOS = new Set([
        "id",
        "entidad",
        "montoOriginal",
        "fechaInicio",
        "fechaPrimerPago",
        "saldoPendiente",
        "fechaSaldo",
        "tasaInteres",
        "tasaPeriodo",
        "frecuenciaCuota",
        "cuota",
        "diasPago",
        "cantidadCuotas",
        "fechaLimite",
        "montoAPagar",
      ]);
      const CAMPOS_PROHIBIDOS_ESTADO = new Set(["estado", "saldado", "pagado", "eliminar", "borrar"]);
      for (const k of Object.keys(args)) {
        if (CAMPOS_PROHIBIDOS_ESTADO.has(k)) {
          throw new Error(
            `editar_prestamo no permite modificar '${k}'. Esta herramienta no crea, elimina ni marca préstamos como saldados.`
          );
        }
        if (k === "tipoPago") {
          throw new Error(
            "No envíes 'tipoPago'; usa 'frecuenciaCuota' ('Mensual', 'Quincenal', 'Personalizado' o 'Fecha límite') y el tipo se deduce automáticamente."
          );
        }
        if (!CAMPOS_PERMITIDOS.has(k)) {
          throw new Error(`Campo no permitido en editar_prestamo: '${k}'.`);
        }
      }

      const camposEnviados = Object.keys(args).filter((k) => k !== "id" && args[k] !== undefined);
      if (camposEnviados.length === 0) {
        throw new Error("Debes enviar al menos un campo del préstamo para modificar.");
      }

      const [prestamosRaw, movimientosRaw, entidadesRaw] = await Promise.all([
        getAll("prestamos"),
        getAll("movimientos"),
        getAll("entidades"),
      ]);

      const actual = buscarPrestamoPorIdOCodigo(prestamosRaw, idQuery);
      if (!actual) {
        throw new Error(`No se encontró ningún préstamo con ID o código "${idQuery}".`);
      }

      const anterior = formatearPrestamoMcp(actual, movimientosRaw, hoy);
      const patch = {};

      if (args.entidad !== undefined) {
        const entLimpia = sanitizeText(args.entidad, 120);
        if (!entLimpia) throw new Error("El campo 'entidad' no puede estar vacío.");
        patch.entidadName = entLimpia;
        const entNorm = normalizarTexto(entLimpia);
        const entMatch = entidadesRaw.find((e) => e.name && normalizarTexto(e.name) === entNorm);
        if (entMatch) {
          patch.entidadId = entMatch.id;
        }
      }

      if (args.montoOriginal !== undefined) {
        const monto = parsePositiveAmount(args.montoOriginal, "montoOriginal");
        patch.montoAprobado = monto;
      }

      if (args.fechaInicio !== undefined) {
        const f = String(args.fechaInicio || "").trim();
        if (!isValidYmd(f)) throw new Error("La 'fechaInicio' debe tener formato YYYY-MM-DD válido.");
        patch.fechaInicio = f;
      }

      if (args.tasaInteres !== undefined) {
        const tasa = parseNonNegativeAmount(args.tasaInteres, "tasaInteres");
        if (args.tasaPeriodo !== "mensual" && args.tasaPeriodo !== "anual") {
          throw new Error(
            "Cuando envías 'tasaInteres', debes indicar también 'tasaPeriodo' como 'mensual' o 'anual'."
          );
        }
        patch.tasaInteres = tasa;
        patch.tasaPeriodo = args.tasaPeriodo;
      } else if (args.tasaPeriodo !== undefined) {
        if (args.tasaPeriodo !== "mensual" && args.tasaPeriodo !== "anual") {
          throw new Error("El campo 'tasaPeriodo' debe ser 'mensual' o 'anual'.");
        }
        if (actual.tasaInteres == null) {
          throw new Error(
            "No puedes registrar 'tasaPeriodo' sin una 'tasaInteres' registrada. Envía ambos campos."
          );
        }
        patch.tasaPeriodo = args.tasaPeriodo;
      }

      if (args.frecuenciaCuota !== undefined) {
        if (!FRECUENCIAS_PRESTAMO_VALIDAS.includes(args.frecuenciaCuota)) {
          throw new Error(
            `frecuenciaCuota inválida. Valores permitidos: ${FRECUENCIAS_PRESTAMO_VALIDAS.join(", ")}.`
          );
        }
        patch.frecuenciaCuota = args.frecuenciaCuota;
        if (args.frecuenciaCuota !== "Mensual") {
          patch.dividirEnQuincenas = false;
        }
      }

      const frecuenciaEfectiva = patch.frecuenciaCuota || actual.frecuenciaCuota || "Mensual";

      if (args.fechaPrimerPago !== undefined) {
        const fPrimer = String(args.fechaPrimerPago || "").trim();
        if (!fPrimer) {
          patch.fechaPrimerPago = null;
        } else {
          if (frecuenciaEfectiva !== "Mensual" && frecuenciaEfectiva !== "Quincenal") {
            throw new Error("'fechaPrimerPago' solo aplica a préstamos con frecuencia 'Mensual' o 'Quincenal'.");
          }
          if (!obtenerPrimerPagoPrestamoMcp({ frecuenciaCuota: frecuenciaEfectiva, fechaPrimerPago: fPrimer })) {
            throw new Error("La 'fechaPrimerPago' debe ser una fecha real en formato YYYY-MM-DD.");
          }
          const inicioEfectivo = patch.fechaInicio || actual.fechaInicio;
          if (isValidYmd(inicioEfectivo) && fPrimer < inicioEfectivo) {
            throw new Error(`La 'fechaPrimerPago' no puede ser anterior a la fecha de inicio (${inicioEfectivo}).`);
          }
          patch.fechaPrimerPago = fPrimer;
        }
      }

      if (args.cuota !== undefined) {
        const cuotaVal = parsePositiveAmount(args.cuota, "cuota");
        if (frecuenciaEfectiva === "Fecha límite") {
          throw new Error(
            "Un préstamo de pago único ('Fecha límite') no lleva 'cuota'. Usa 'montoAPagar' o cambia primero 'frecuenciaCuota'."
          );
        }
        patch.cuota = cuotaVal;
      }

      if (args.diasPago !== undefined) {
        if (frecuenciaEfectiva === "Fecha límite") {
          throw new Error("Un préstamo de pago único ('Fecha límite') no lleva 'diasPago'. Usa 'fechaLimite'.");
        }
        if (!Array.isArray(args.diasPago) || args.diasPago.length === 0) {
          throw new Error("El campo 'diasPago' debe ser una lista de días enteros entre 1 y 31.");
        }
        const diasLimpios = args.diasPago.map((d) => Number(d));
        if (diasLimpios.some((d) => !Number.isInteger(d) || d < 1 || d > 31)) {
          throw new Error("Todos los valores de 'diasPago' deben ser enteros entre 1 y 31.");
        }
        const unicos = Array.from(new Set(diasLimpios)).sort((a, b) => a - b);
        if (unicos.length !== diasLimpios.length) {
          throw new Error("Los días en 'diasPago' no pueden repetirse.");
        }
        if (frecuenciaEfectiva === "Mensual" && unicos.length !== 1) {
          throw new Error("Para frecuencia 'Mensual', 'diasPago' debe contener exactamente 1 día (entre 1 y 31).");
        }
        if (frecuenciaEfectiva === "Quincenal" && unicos.length !== 2) {
          throw new Error(
            "Para frecuencia 'Quincenal', 'diasPago' debe contener exactamente 2 días distintos (por ejemplo [15, 30])."
          );
        }
        patch.diasPago = unicos;
      }

      if (args.cantidadCuotas !== undefined) {
        const cant = Number(args.cantidadCuotas);
        if (!Number.isInteger(cant) || cant < 1 || cant > 600) {
          throw new Error("El campo 'cantidadCuotas' debe ser un número entero mayor o igual a 1.");
        }
        patch.cantidadCuotas = cant;
      }

      if (args.fechaLimite !== undefined) {
        const fLim = String(args.fechaLimite || "").trim();
        if (!isValidYmd(fLim)) throw new Error("La 'fechaLimite' debe tener formato YYYY-MM-DD válido.");
        patch.fechaLimite = fLim;
      }

      if (args.montoAPagar !== undefined) {
        const mPagar = parsePositiveAmount(args.montoAPagar, "montoAPagar");
        patch.montoAPagar = mPagar;
      }

      if (args.fechaSaldo !== undefined) {
        const fSaldo = String(args.fechaSaldo || "").trim();
        if (!isValidYmd(fSaldo)) throw new Error("La 'fechaSaldo' debe tener formato YYYY-MM-DD válido.");
        patch.fechaSaldo = fSaldo;
      }

      if (args.saldoPendiente !== undefined) {
        const saldoVal = parseNonNegativeAmount(args.saldoPendiente, "saldoPendiente");
        const { totalPagado } = obtenerPagosDePrestamoMcp(actual, movimientosRaw);
        patch.saldoActual = saldoVal;
        patch.saldoOrigen = "usuario";
        patch.fechaSaldo = patch.fechaSaldo || hoy.fechaStr;
        patch.pagadoAlSync = round2Mcp(totalPagado);
      }

      const prestamoRef = db.collection("prestamos").doc(actual.id);
      await prestamoRef.set(
        {
          ...patch,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const prestamoActualizadoRaw = { ...actual, ...patch };
      const nuevo = formatearPrestamoMcp(prestamoActualizadoRaw, movimientosRaw, hoy);

      await registrarAuditoriaMcp(
        "editar_prestamo",
        `Préstamo ${actual.numero || actual.id} (${prestamoActualizadoRaw.entidadName || "sin entidad"}) actualizado: ${Object.keys(patch).join(", ")}`
      );

      return {
        ok: true,
        id: actual.id,
        numero: actual.numero || null,
        camposModificados: Object.keys(patch),
        anterior,
        nuevo,
        movimientosYCuentasSinCambios: true,
      };
    }

    if (name === "mover_cuota_prestamo") {
      const leer = (k) => (typeof args[k] === "string" ? args[k].trim() : "");
      if (!leer("id")) throw new Error("Debes indicar el 'id' o código del préstamo (ej. PT01).");
      for (const k of Object.keys(args)) {
        if (!["id", "fechaActual", "nuevaFecha"].includes(k)) {
          throw new Error(`Campo no permitido en mover_cuota_prestamo: '${sanitizeText(k, 40)}'.`);
        }
      }
      const [prestamosRaw, movimientosRaw, checklistsRaw, diasSnap] = await Promise.all([
        getAll("prestamos"),
        getAll("movimientos"),
        getAll("checklistPagos"),
        db.collection("config").doc("diasCobro").get(),
      ]);
      const actual = buscarPrestamoPorIdOCodigo(prestamosRaw, leer("id"));
      if (!actual) throw new Error(`No se encontró ningún préstamo con ID o código "${sanitizeText(leer("id"), 60)}".`);

      const diasCobro = diasSnap.exists ? diasSnap.data() : {};
      const plan = planearMoverCuotaPrestamoMcp({
        prestamo: actual,
        movimientos: movimientosRaw,
        checklists: Object.fromEntries(checklistsRaw.map((c) => [c.id, c.items || {}])),
        fechaActual: leer("fechaActual"),
        nuevaFecha: leer("nuevaFecha"),
        hoyStr: hoy.fechaStr,
        diasCobro,
        periodoHoy: clasificarFechaMcp(hoy.fechaStr, diasCobro) || {
          year: hoy.year,
          month: hoy.month,
          quincena: hoy.day <= 15 ? "Q1" : "Q2",
        },
      });

      await db
        .collection("prestamos")
        .doc(actual.id)
        .set(
          { [plan.campo]: { [plan.origenKey]: plan.valor }, updatedAt: FieldValue.serverTimestamp() },
          { merge: true }
        );
      await registrarAuditoriaMcp(
        "mover_cuota_prestamo",
        `Cuota de ${actual.numero || actual.id} (${actual.entidadName || "sin entidad"}) movida del ${leer("fechaActual")} al ${leer("nuevaFecha")}`
      );
      return {
        ok: true,
        id: actual.id,
        numero: actual.numero || null,
        entidad: actual.entidadName || "",
        monto: plan.monto,
        fechaAnterior: leer("fechaActual"),
        nuevaFecha: leer("nuevaFecha"),
        periodoDestino: plan.periodoDestino,
        itemKeyDestino: plan.itemKeyDestino,
        nota: "Solo se movió esta cuota en SmartFinance. El acuerdo con la entidad no cambia.",
      };
    }

    if (name === "editar_tarjeta_credito") {
      rechazarDatosSensiblesTarjeta(args);
      const CAMPOS_COMUNES = ["diaCorte", "diaPago", "proximaFechaCorte", "proximoVencimientoPago", "tasaInteresAnual", "ultimos4"];
      const CAMPOS_MONEDA = [
        "limiteAprobado",
        "balanceALaFecha",
        "fechaBalance",
        "balanceAlCorte",
        "fechaBalanceCorte",
        "vencimientoBalanceCorte",
        "pagoMinimo",
      ];
      for (const k of Object.keys(args)) {
        if (k !== "id" && k !== "moneda" && !CAMPOS_COMUNES.includes(k) && !CAMPOS_MONEDA.includes(k)) {
          throw new Error(`Campo no permitido en editar_tarjeta_credito: '${sanitizeText(k, 40)}'.`);
        }
      }
      const enviado = (k) => args[k] !== undefined;
      const id = typeof args.id === "string" ? args.id.trim() : "";
      if (!id) throw new Error("Debes indicar el 'id' de la tarjeta. Consúltalo con consultar_tarjetas_credito.");
      const conMoneda = CAMPOS_MONEDA.some(enviado);
      if (!conMoneda && !CAMPOS_COMUNES.some(enviado)) throw new Error("Debes enviar al menos un dato de la tarjeta para modificar.");
      const moneda = args.moneda;
      if (enviado("moneda") && !MONEDAS_TARJETA.includes(moneda)) throw new Error("La 'moneda' debe ser 'RD' o 'USD'.");
      if (conMoneda && !moneda) {
        throw new Error("Indica la 'moneda' (RD o USD) del límite, los balances o el pago mínimo que envías.");
      }

      // Un monto vacío no es cero: se rechaza en vez de guardarse como 0.
      const leerMonto = (k) => {
        const v = args[k];
        if (typeof v !== "number" && !(typeof v === "string" && v.trim())) throw new Error(`El campo '${k}' debe ser un número.`);
        return parseNonNegativeAmount(v, k);
      };
      const leerDia = (k) => {
        const n = Number(args[k]);
        if (args[k] === null || args[k] === "" || !Number.isInteger(n) || n < 1 || n > 31) {
          throw new Error(`El campo '${k}' debe ser un día entero entre 1 y 31.`);
        }
        return n;
      };
      const leerFecha = (k, { vaciable = false } = {}) => {
        const f = String(args[k] ?? "").trim();
        if (!f && vaciable) return null;
        if (!esFechaReal(f)) throw new Error(`'${k}' debe ser una fecha real en formato YYYY-MM-DD.`);
        return f;
      };

      const [tarjetasRaw, movimientosRaw] = await Promise.all([getAll("tarjetas"), getAll("movimientos")]);
      const actual = tarjetasRaw.find((t) => t.id === id);
      if (!actual) {
        throw new Error("No existe ninguna tarjeta con ese ID. Consulta los IDs con consultar_tarjetas_credito.");
      }
      if (actual.tipoTarjeta && actual.tipoTarjeta !== "Crédito") {
        throw new Error("Esa tarjeta no es de crédito; esta herramienta solo edita tarjetas de crédito.");
      }

      const anterior = formatearTarjetaMcp(actual, movimientosRaw, hoy);
      const patch = {};
      const avisos = [];

      if (enviado("diaCorte")) patch.fechaCorte = leerDia("diaCorte");
      if (enviado("diaPago")) patch.fechaPago = leerDia("diaPago");
      if (enviado("proximaFechaCorte")) patch.proximaFechaCorte = leerFecha("proximaFechaCorte", { vaciable: true });
      if (enviado("proximoVencimientoPago")) {
        patch.proximoVencimientoPago = leerFecha("proximoVencimientoPago", { vaciable: true });
      }
      if (enviado("tasaInteresAnual")) {
        patch.tasaInteres = leerMonto("tasaInteresAnual");
        if (patch.tasaInteres > 1000) throw new Error("La 'tasaInteresAnual' debe estar entre 0 y 1000 %.");
      }
      if (enviado("ultimos4")) {
        const u4 = String(args.ultimos4 ?? "").trim();
        if (!/^\d{4}$/.test(u4)) throw new Error("'ultimos4' debe tener exactamente 4 dígitos.");
        patch.ultimos4 = u4;
      }

      if (conMoneda) {
        const c = CAMPOS_TARJETA_MONEDA[moneda];
        if (enviado("limiteAprobado")) patch[c.limite] = leerMonto("limiteAprobado");
        if (enviado("pagoMinimo")) patch[c.pagoMinimo] = leerMonto("pagoMinimo");

        if (enviado("balanceALaFecha")) {
          const monto = leerMonto("balanceALaFecha");
          const fechaDato = enviado("fechaBalance") ? leerFecha("fechaBalance") : hoy.fechaStr;
          if (fechaDato > hoy.fechaStr) throw new Error("La 'fechaBalance' no puede ser futura.");
          patch[c.saldo] = monto;
          patch[c.registrado] = {
            monto,
            fecha: fechaDato,
            origen: "registrado",
            registradoPor: subjectEmail,
            registradoDesde: "conector",
            registradoEn: new Date().toISOString(),
          };
        } else if (enviado("fechaBalance")) {
          throw new Error("Envía 'fechaBalance' junto con 'balanceALaFecha'.");
        }

        if (enviado("balanceAlCorte") || enviado("fechaBalanceCorte") || enviado("vencimientoBalanceCorte")) {
          if (enviado("balanceAlCorte")) patch[c.corte] = leerMonto("balanceAlCorte");
          else if (numeroTarjeta(actual[c.corte]) === null) {
            throw new Error("Esa moneda no tiene balance al corte registrado. Envía también 'balanceAlCorte'.");
          }
          const fechaCorte = enviado("fechaBalanceCorte")
            ? leerFecha("fechaBalanceCorte")
            : enviado("balanceAlCorte")
              ? fechaCorteParaRegistrar({ ...actual, ...patch }, moneda, hoy.fechaStr)
              : actual[c.fechaCorte] || null;
          if (!fechaCorte) {
            throw new Error("Indica 'fechaBalanceCorte': la tarjeta no tiene día de corte para calcular la fecha del corte.");
          }
          if (fechaCorte > hoy.fechaStr) throw new Error("La 'fechaBalanceCorte' no puede ser futura.");
          if (fechaCorte !== actual[c.fechaCorte]) {
            patch[c.fechaCorte] = fechaCorte;
            patch[c.vencimiento] = null; // el vencimiento guardado era de otro corte
          }
          if (enviado("vencimientoBalanceCorte")) {
            const vence = leerFecha("vencimientoBalanceCorte", { vaciable: true });
            if (vence && vence < fechaCorte) throw new Error("El 'vencimientoBalanceCorte' no puede ser anterior al corte.");
            patch[c.vencimiento] = vence;
          }
        }

        if (moneda === "USD" && !actual.tieneMonedaSecundaria) {
          patch.tieneMonedaSecundaria = true;
          avisos.push("Se activó el manejo de dólares en la tarjeta.");
        }
      }

      const actualizada = { ...actual, ...patch };
      const nuevo = formatearTarjetaMcp(actualizada, movimientosRaw, hoy);
      if (conMoneda) {
        const d = moneda === "USD" ? nuevo.dolares : nuevo.pesos;
        for (const [campo, etiqueta] of [
          ["balanceALaFecha", "El balance a la fecha"],
          ["balanceAlCorte", "El balance al corte"],
        ]) {
          if (typeof d.limiteAprobado === "number" && typeof d[campo] === "number" && d[campo] > d.limiteAprobado) {
            avisos.push(
              `${etiqueta} (${fmtMonedaTarjeta(moneda, d[campo])}) pasa del límite aprobado (${fmtMonedaTarjeta(moneda, d.limiteAprobado)}): puede haber sobregiro. Se guardó igual.`
            );
          }
        }
      }

      await db
        .collection("tarjetas")
        .doc(actual.id)
        .set({ ...patch, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      await registrarAuditoriaMcp(
        "editar_tarjeta_credito",
        `Tarjeta ${anterior.nombre} actualizada: ${Object.keys(args).filter((k) => k !== "id").join(", ")}`
      );

      return {
        ok: true,
        id: actual.id,
        camposModificados: Object.keys(args).filter((k) => k !== "id" && k !== "moneda"),
        ...(conMoneda ? { moneda } : {}),
        avisos,
        anterior,
        nuevo,
        movimientosPagosYChecklistSinCambios: true,
      };
    }

    throw new Error(`Herramienta desconocida: ${name}`);
  }

  async function verifyBearerToken(req) {
    const authHeader = String(req.get("authorization") || "");
    if (!authHeader.startsWith("Bearer ")) return null;
    const rawToken = authHeader.slice(7).trim();
    if (!rawToken || rawToken.length < 20) return null;

    const cfgSnap = await db.collection("config").doc("claudeMcpAuth").get();
    if (!cfgSnap.exists || cfgSnap.data()?.activo === false) return null;

    const tokenHash = sha256Hex(rawToken);
    const tokRef = db.collection("mcpOAuthTokens").doc(tokenHash);
    const tokSnap = await tokRef.get();
    if (!tokSnap.exists) return null;

    const data = tokSnap.data();
    if (data.revoked || data.type !== "access") return null;
    if (!data.expiresAt || Date.now() > Number(data.expiresAt)) return null;

    tokRef.set({ lastUsedAt: Date.now() }, { merge: true }).catch(() => {});
    db.collection("config")
      .doc("claudeMcpAuth")
      .set({ ultimoUso: new Date().toISOString() }, { merge: true })
      .catch(() => {});

    return data;
  }

  function renderAuthorizeHtml({
    actionUrl,
    clientName,
    clientId,
    redirectUri,
    state,
    codeChallenge,
    codeChallengeMethod,
    scope,
    csrfNonce,
    errorMsg = "",
    notConfigured = false,
    permitirEscritura = false,
  }) {
    const modoBadge = permitirEscritura ? "LECTURA Y ESCRITURA CONTROLADA · OAUTH 2.1" : "SOLO LECTURA · OAUTH 2.1";
    const modoDesc = permitirEscritura
      ? "solicita acceso en tiempo real a SmartFinance para consultar y registrar movimientos, presupuesto y checklist."
      : "solicita acceso de <strong>solo lectura</strong> a tus cuentas, tarjetas, combustible y movimientos de SmartFinance.";
    const modoNota = permitirEscritura
      ? "• Escritura activada por ti en Configuración (sin borrados; puedes pausarla en cualquier momento)."
      : "• Nunca podrá modificar ni borrar tus datos.";
    const btnTexto = permitirEscritura ? "Autorizar acceso a SmartFinance" : "Autorizar acceso de solo lectura";

    return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Autorizar acceso · SmartFinance MCP</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f4f1ea;color:#1f1d18;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:20px;box-sizing:border-box}
    .card{width:100%;max-width:420px;background:#fffefc;border:1px solid #e2dac9;border-radius:14px;padding:24px;box-shadow:0 12px 32px rgba(25,22,16,.08)}
    h1{margin:0 0 6px;font-size:19px;font-weight:700}
    p{margin:0 0 14px;font-size:13.5px;color:#5c574b;line-height:1.5}
    .badge{display:inline-block;font-size:11px;font-weight:700;padding:3px 9px;border-radius:6px;background:#ebf3ec;color:#2f6841;margin-bottom:12px}
    .box{background:#f7f4ec;border:1px solid #e5decb;border-radius:9px;padding:10px 12px;font-size:12.5px;color:#464239;margin-bottom:16px;line-height:1.45}
    label{display:block;font-size:12px;font-weight:600;margin-bottom:6px;color:#3d3a32}
    input[type="password"]{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cfc6b2;border-radius:8px;font-size:14px;background:#fff;margin-bottom:14px}
    .err{background:#fdecea;color:#9b2c2c;border:1px solid #f5c2c0;border-radius:8px;padding:9px 11px;font-size:12.5px;margin-bottom:14px}
    button{width:100%;padding:11px 14px;border:none;border-radius:9px;background:#2f6841;color:#fff;font-size:14px;font-weight:700;cursor:pointer}
    button:hover{background:#265635}
    .foot{margin-top:12px;font-size:11.5px;color:#787264;text-align:center}
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${escapeHtml(modoBadge)}</div>
    <h1>Conectar SmartFinance con ${escapeHtml(clientName || "Claude")}</h1>
    <p><strong>${escapeHtml(clientName || "Claude")}</strong> ${modoDesc}</p>
    <div class="box">
      • Cuenta propietaria: <strong>${escapeHtml(ALLOWED_EMAIL)}</strong><br />
      • Permiso solicitado: <strong>${escapeHtml(scope || "finance:read")}</strong><br />
      ${modoNota}
    </div>
    ${errorMsg ? `<div class="err">${escapeHtml(errorMsg)}</div>` : ""}
    ${
      notConfigured
        ? `<div class="err">Aún no has definido tu clave de acceso MCP. Abre SmartFinance → Configuración → Conector MCP para Claude, guarda una clave y vuelve a conectar.</div>`
        : `<form method="POST" action="${escapeHtml(actionUrl)}">
      <input type="hidden" name="client_id" value="${escapeHtml(clientId)}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(redirectUri)}" />
      <input type="hidden" name="state" value="${escapeHtml(state)}" />
      <input type="hidden" name="code_challenge" value="${escapeHtml(codeChallenge)}" />
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(codeChallengeMethod)}" />
      <input type="hidden" name="scope" value="${escapeHtml(scope)}" />
      <input type="hidden" name="csrf_nonce" value="${escapeHtml(csrfNonce)}" />
      <label for="passcode">Clave de acceso MCP (definida en SmartFinance → Configuración)</label>
      <input id="passcode" name="passcode" type="password" autocomplete="current-password" required autofocus placeholder="Ingresa tu clave MCP" />
      <button type="submit">${escapeHtml(btnTexto)}</button>
    </form>`
    }
    <div class="foot">Puedes pausar la escritura o revocar el acceso en cualquier momento desde Configuración.</div>
  </div>
</body>
</html>`;
  }

  async function issueCsrfNonce() {
    const nonce = randomToken(24);
    await db.collection("mcpOAuthNonces").doc(sha256Hex(nonce)).set({
      createdAt: Date.now(),
      expiresAt: Date.now() + CSRF_NONCE_TTL_MS,
    });
    return nonce;
  }

  async function consumeCsrfNonce(nonce) {
    if (!nonce || typeof nonce !== "string") return false;
    const ref = db.collection("mcpOAuthNonces").doc(sha256Hex(nonce));
    const snap = await ref.get();
    if (!snap.exists) return false;
    const data = snap.data();
    await ref.delete().catch(() => {});
    return Boolean(data?.expiresAt && Date.now() <= Number(data.expiresAt));
  }

  async function checkAndIncrementRateLimit(ipKey, success) {
    const ref = db.collection("mcpOAuthRateLimit").doc(sha256Hex(ipKey || "unknown"));
    const now = Date.now();
    if (success) {
      await ref.delete().catch(() => {});
      return { blocked: false };
    }
    const snap = await ref.get();
    const prev = snap.exists ? snap.data() : null;
    if (prev && prev.windowStart && now - Number(prev.windowStart) < RATE_LIMIT_WINDOW_MS) {
      const nextCount = (Number(prev.attempts) || 0) + 1;
      await ref.set({ windowStart: prev.windowStart, attempts: nextCount, updatedAt: now }, { merge: true });
      return { blocked: nextCount >= RATE_LIMIT_MAX_ATTEMPTS };
    }
    await ref.set({ windowStart: now, attempts: 1, updatedAt: now });
    return { blocked: false };
  }

  async function isRateLimited(ipKey) {
    const ref = db.collection("mcpOAuthRateLimit").doc(sha256Hex(ipKey || "unknown"));
    const snap = await ref.get();
    if (!snap.exists) return false;
    const data = snap.data();
    if (!data?.windowStart || Date.now() - Number(data.windowStart) >= RATE_LIMIT_WINDOW_MS) return false;
    return (Number(data.attempts) || 0) >= RATE_LIMIT_MAX_ATTEMPTS;
  }

  async function handleRequest(req, res) {
    applyCors(req, res);
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }

    const { baseUrl } = resolvePublicBase(req);
    const rawPath = String(req.path || "/").replace(/\/+$/, "") || "/";
    const path = rawPath.replace(/^\/mcpServer(?=\/|$)/, "") || "/";

    // 1. RFC 9728: OAuth Protected Resource Metadata
    if (
      req.method === "GET" &&
      (path === "/.well-known/oauth-protected-resource" ||
        path === "/.well-known/oauth-protected-resource/mcp")
    ) {
      res.json({
        resource: `${baseUrl}/mcp`,
        authorization_servers: [baseUrl],
        scopes_supported: ["finance:read", "finance:write"],
        bearer_methods_supported: ["header"],
      });
      return;
    }

    // 2. RFC 8414: OAuth Authorization Server Metadata
    if (
      req.method === "GET" &&
      (path === "/.well-known/oauth-authorization-server" ||
        path === "/.well-known/oauth-authorization-server/mcp" ||
        path === "/.well-known/openid-configuration")
    ) {
      res.json({
        issuer: baseUrl,
        authorization_endpoint: `${baseUrl}/oauth/authorize`,
        token_endpoint: `${baseUrl}/oauth/token`,
        registration_endpoint: `${baseUrl}/oauth/register`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
        code_challenge_methods_supported: ["S256"],
        scopes_supported: ["finance:read", "finance:write"],
      });
      return;
    }

    // 3. RFC 7591: Dynamic Client Registration
    if (req.method === "POST" && path === "/oauth/register") {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris.filter(isAllowedRedirectUri) : [];
      if (redirectUris.length === 0) {
        res.status(400).json({ error: "invalid_redirect_uri", error_description: "No se proporcionó un redirect_uri autorizado." });
        return;
      }

      const clientId = `sfmcp_cli_${randomToken(16)}`;
      const clientName = String(body.client_name || "Claude").trim().slice(0, 80) || "Claude";
      await db.collection("mcpOAuthClients").doc(clientId).set({
        clientId,
        clientName,
        redirectUris,
        createdAt: Date.now(),
      });

      res.status(201).json({
        client_id: clientId,
        client_name: clientName,
        redirect_uris: redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      });
      return;
    }

    // 4. OAuth 2.1 Authorization Endpoint
    if (path === "/oauth/authorize" && (req.method === "GET" || req.method === "POST")) {
      res.set(
        "Content-Security-Policy",
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://claude.ai https://claude.com http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'"
      );
      res.set("X-Frame-Options", "DENY");
      res.set("Referrer-Policy", "no-referrer");
      res.set("Cache-Control", "no-store");

      const src = req.method === "GET" ? req.query || {} : req.body || {};
      const clientId = String(src.client_id || "").trim();
      const redirectUri = String(src.redirect_uri || "").trim();
      const state = String(src.state || "").trim();
      const codeChallenge = String(src.code_challenge || "").trim();
      const codeChallengeMethod = String(src.code_challenge_method || "S256").trim();
      const scope = String(src.scope || "finance:read").trim().slice(0, 100);

      if (!clientId || !isAllowedRedirectUri(redirectUri)) {
        res.status(400).type("text/plain").send("Parámetros OAuth inválidos (client_id o redirect_uri no permitido).");
        return;
      }
      if (!codeChallenge || codeChallengeMethod !== "S256") {
        res.status(400).type("text/plain").send("Se requiere PKCE S256 (code_challenge).");
        return;
      }

      const clientSnap = await db.collection("mcpOAuthClients").doc(clientId).get();
      let clientName = "Claude";
      if (clientSnap.exists) {
        const cData = clientSnap.data();
        clientName = cData.clientName || "Claude";
        if (Array.isArray(cData.redirectUris) && !cData.redirectUris.includes(redirectUri)) {
          res.status(400).type("text/plain").send("redirect_uri no coincide con el cliente registrado.");
          return;
        }
      }

      const cfgSnap = await db.collection("config").doc("claudeMcpAuth").get();
      const cfg = cfgSnap.exists ? cfgSnap.data() : null;
      const notConfigured = !cfg || !cfg.passcodeHash || !cfg.passcodeSalt || cfg.activo === false;
      const permitirEscritura = Boolean(cfg?.permitirEscritura === true);

      if (req.method === "GET") {
        if (String(src.response_type || "") !== "code") {
          res.status(400).type("text/plain").send("response_type debe ser 'code'.");
          return;
        }
        const csrfNonce = notConfigured ? "" : await issueCsrfNonce();
        res.status(200).type("html").send(
          renderAuthorizeHtml({
            actionUrl: `${baseUrl}/oauth/authorize`,
            clientName,
            clientId,
            redirectUri,
            state,
            codeChallenge,
            codeChallengeMethod,
            scope,
            csrfNonce,
            notConfigured,
            permitirEscritura,
          })
        );
        return;
      }

      if (notConfigured) {
        res.status(403).type("html").send(
          renderAuthorizeHtml({
            actionUrl: `${baseUrl}/oauth/authorize`,
            clientName,
            clientId,
            redirectUri,
            state,
            codeChallenge,
            codeChallengeMethod,
            scope,
            csrfNonce: "",
            notConfigured: true,
          })
        );
        return;
      }

      const clientIp = String(req.get("x-forwarded-for") || req.ip || "unknown").split(",")[0].trim();
      if (await isRateLimited(clientIp)) {
        const nextNonce = await issueCsrfNonce();
        res.status(429).type("html").send(
          renderAuthorizeHtml({
            actionUrl: `${baseUrl}/oauth/authorize`,
            clientName,
            clientId,
            redirectUri,
            state,
            codeChallenge,
            codeChallengeMethod,
            scope,
            csrfNonce: nextNonce,
            errorMsg: "Demasiados intentos fallidos. Espera 15 minutos e intenta nuevamente.",
          })
        );
        return;
      }

      const validNonce = await consumeCsrfNonce(src.csrf_nonce);
      if (!validNonce) {
        const nextNonce = await issueCsrfNonce();
        res.status(400).type("html").send(
          renderAuthorizeHtml({
            actionUrl: `${baseUrl}/oauth/authorize`,
            clientName,
            clientId,
            redirectUri,
            state,
            codeChallenge,
            codeChallengeMethod,
            scope,
            csrfNonce: nextNonce,
            errorMsg: "La sesión del formulario expiró. Vuelve a ingresar tu clave MCP.",
          })
        );
        return;
      }

      const passcode = String(src.passcode || "");
      const okPass = verifyPasswordScrypt(passcode, cfg.passcodeSalt, cfg.passcodeHash);
      if (!okPass) {
        await checkAndIncrementRateLimit(clientIp, false);
        const nextNonce = await issueCsrfNonce();
        res.status(401).type("html").send(
          renderAuthorizeHtml({
            actionUrl: `${baseUrl}/oauth/authorize`,
            clientName,
            clientId,
            redirectUri,
            state,
            codeChallenge,
            codeChallengeMethod,
            scope,
            csrfNonce: nextNonce,
            errorMsg: "Clave de acceso MCP incorrecta. Verifica la clave configurada en SmartFinance.",
          })
        );
        return;
      }

      await checkAndIncrementRateLimit(clientIp, true);

      const code = randomToken(32);
      await db.collection("mcpOAuthCodes").doc(sha256Hex(code)).set({
        clientId,
        clientName,
        redirectUri,
        codeChallenge,
        codeChallengeMethod,
        scope: scope || "finance:read",
        subject: ALLOWED_EMAIL,
        createdAt: Date.now(),
        expiresAt: Date.now() + AUTH_CODE_TTL_MS,
      });

      const dest = new URL(redirectUri);
      dest.searchParams.set("code", code);
      if (state) dest.searchParams.set("state", state);
      res.redirect(302, dest.toString());
      return;
    }

    // 5. OAuth 2.1 Token Endpoint
    if (req.method === "POST" && path === "/oauth/token") {
      res.set("Cache-Control", "no-store");
      res.set("Pragma", "no-cache");

      const body = req.body && typeof req.body === "object" ? req.body : {};
      const grantType = String(body.grant_type || "").trim();

      if (grantType === "authorization_code") {
        const code = String(body.code || "").trim();
        const codeVerifier = String(body.code_verifier || "").trim();
        const redirectUri = String(body.redirect_uri || "").trim();
        const clientId = String(body.client_id || "").trim();

        if (!code || !codeVerifier) {
          res.status(400).json({ error: "invalid_request", error_description: "Faltan code o code_verifier." });
          return;
        }

        const codeRef = db.collection("mcpOAuthCodes").doc(sha256Hex(code));
        const codeSnap = await codeRef.get();
        if (!codeSnap.exists) {
          res.status(400).json({ error: "invalid_grant", error_description: "Código de autorización inválido o ya utilizado." });
          return;
        }

        const codeData = codeSnap.data();
        await codeRef.delete().catch(() => {});

        if (!codeData.expiresAt || Date.now() > Number(codeData.expiresAt)) {
          res.status(400).json({ error: "invalid_grant", error_description: "El código de autorización expiró." });
          return;
        }
        if (redirectUri && redirectUri !== codeData.redirectUri) {
          res.status(400).json({ error: "invalid_grant", error_description: "redirect_uri no coincide." });
          return;
        }
        if (clientId && clientId !== codeData.clientId) {
          res.status(400).json({ error: "invalid_grant", error_description: "client_id no coincide." });
          return;
        }

        const computedChallenge = sha256Base64Url(codeVerifier);
        if (!timingSafeEqualStr(computedChallenge, codeData.codeChallenge)) {
          res.status(400).json({ error: "invalid_grant", error_description: "Verificación PKCE fallida." });
          return;
        }

        const accessToken = `sfmcp_${randomToken(32)}`;
        const refreshToken = `sfmcpr_${randomToken(32)}`;
        const now = Date.now();
        const sessionId = randomToken(12);

        await Promise.all([
          db.collection("mcpOAuthTokens").doc(sha256Hex(accessToken)).set({
            type: "access",
            sessionId,
            clientId: codeData.clientId,
            clientName: codeData.clientName || "Claude",
            scope: codeData.scope || "finance:read",
            subject: ALLOWED_EMAIL,
            revoked: false,
            createdAt: now,
            lastUsedAt: now,
            expiresAt: now + ACCESS_TOKEN_TTL_MS,
          }),
          db.collection("mcpOAuthTokens").doc(sha256Hex(refreshToken)).set({
            type: "refresh",
            sessionId,
            clientId: codeData.clientId,
            clientName: codeData.clientName || "Claude",
            scope: codeData.scope || "finance:read",
            subject: ALLOWED_EMAIL,
            revoked: false,
            createdAt: now,
            expiresAt: now + REFRESH_TOKEN_TTL_MS,
          }),
        ]);

        res.json({
          access_token: accessToken,
          token_type: "Bearer",
          expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
          refresh_token: refreshToken,
          scope: codeData.scope || "finance:read",
        });
        return;
      }

      if (grantType === "refresh_token") {
        const refreshToken = String(body.refresh_token || "").trim();
        if (!refreshToken) {
          res.status(400).json({ error: "invalid_request", error_description: "Falta refresh_token." });
          return;
        }

        const cfgSnap = await db.collection("config").doc("claudeMcpAuth").get();
        if (!cfgSnap.exists || cfgSnap.data()?.activo === false) {
          res.status(400).json({ error: "invalid_grant", error_description: "El conector MCP está pausado." });
          return;
        }

        const refDoc = db.collection("mcpOAuthTokens").doc(sha256Hex(refreshToken));
        const refSnap = await refDoc.get();
        if (!refSnap.exists) {
          res.status(400).json({ error: "invalid_grant", error_description: "refresh_token inválido." });
          return;
        }
        const refData = refSnap.data();
        if (refData.revoked || refData.type !== "refresh" || Date.now() > Number(refData.expiresAt)) {
          res.status(400).json({ error: "invalid_grant", error_description: "refresh_token revocado o expirado." });
          return;
        }

        await refDoc.set({ revoked: true, rotatedAt: Date.now() }, { merge: true });

        const nextAccess = `sfmcp_${randomToken(32)}`;
        const nextRefresh = `sfmcpr_${randomToken(32)}`;
        const now = Date.now();
        const sessionId = refData.sessionId || randomToken(12);

        await Promise.all([
          db.collection("mcpOAuthTokens").doc(sha256Hex(nextAccess)).set({
            type: "access",
            sessionId,
            clientId: refData.clientId,
            clientName: refData.clientName || "Claude",
            scope: refData.scope || "finance:read",
            subject: ALLOWED_EMAIL,
            revoked: false,
            createdAt: now,
            lastUsedAt: now,
            expiresAt: now + ACCESS_TOKEN_TTL_MS,
          }),
          db.collection("mcpOAuthTokens").doc(sha256Hex(nextRefresh)).set({
            type: "refresh",
            sessionId,
            clientId: refData.clientId,
            clientName: refData.clientName || "Claude",
            scope: refData.scope || "finance:read",
            subject: ALLOWED_EMAIL,
            revoked: false,
            createdAt: now,
            expiresAt: now + REFRESH_TOKEN_TTL_MS,
          }),
        ]);

        res.json({
          access_token: nextAccess,
          token_type: "Bearer",
          expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
          refresh_token: nextRefresh,
          scope: refData.scope || "finance:read",
        });
        return;
      }

      res.status(400).json({ error: "unsupported_grant_type" });
      return;
    }

    // 6. Endpoint MCP Streamable HTTP (/mcp o /)
    if (path === "/mcp" || path === "/") {
      const tokenData = await verifyBearerToken(req);
      if (!tokenData) {
        res
          .status(401)
          .set("WWW-Authenticate", `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource"`)
          .json({ error: "unauthorized", error_description: "Se requiere autenticación OAuth Bearer válida." });
        return;
      }

      if (req.method === "GET") {
        res.status(405).json({ error: "method_not_allowed", message: "Use POST para solicitudes JSON-RPC MCP." });
        return;
      }

      if (req.method === "DELETE") {
        res.status(204).end();
        return;
      }

      if (req.method !== "POST") {
        res.status(405).end();
        return;
      }

      const payload = req.body;
      if (!payload || typeof payload !== "object") {
        res.status(400).json({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Cuerpo JSON-RPC inválido." },
        });
        return;
      }

      const handleSingleRpc = async (msg) => {
        if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
          return {
            jsonrpc: "2.0",
            id: msg?.id ?? null,
            error: { code: -32600, message: "Solicitud JSON-RPC 2.0 inválida." },
          };
        }

        const isNotification = msg.id === undefined;

        if (msg.method === "notifications/initialized" || msg.method === "notifications/cancelled") {
          return null;
        }

        if (msg.method === "initialize") {
          const reqVer = String(msg.params?.protocolVersion || "");
          const protocolVersion = MCP_PROTOCOL_VERSIONS.includes(reqVer) ? reqVer : MCP_PROTOCOL_VERSIONS[0];
          return {
            jsonrpc: "2.0",
            id: msg.id,
            result: {
              protocolVersion,
              capabilities: {
                tools: { listChanged: false },
              },
              serverInfo: {
                name: "smartfinance-mcp",
                version: "1.1.0",
              },
              instructions:
                "Servidor MCP de SmartFinance (moneda principal DOP / RD$, zona horaria America/Santo_Domingo). Permite consultar en tiempo real saldos, tarjetas, presupuesto, checklist y movimientos; y cuando el usuario activa la escritura en Configuración, también permite registrar gastos rápidos, ingresos, combustible, actualizar el presupuesto, marcar pagos en el checklist y crear recordatorios. Lo único que puede eliminar son tareas de 'Mis tareas', una por una y solo después de que el usuario autorice esa tarea; nunca elimina otros datos. Antes de marcar un pago en el checklist o editar presupuesto, consulta primero consultar_presupuesto_y_checklist si tienes dudas sobre el nombre exacto.",
            },
          };
        }

        if (msg.method === "ping") {
          return { jsonrpc: "2.0", id: msg.id, result: {} };
        }

        if (msg.method === "tools/list") {
          return {
            jsonrpc: "2.0",
            id: msg.id,
            result: { tools: MCP_TOOLS },
          };
        }

        if (msg.method === "resources/list") {
          return { jsonrpc: "2.0", id: msg.id, result: { resources: [] } };
        }

        if (msg.method === "prompts/list") {
          return { jsonrpc: "2.0", id: msg.id, result: { prompts: [] } };
        }

        if (msg.method === "tools/call") {
          const toolName = String(msg.params?.name || "");
          const toolArgs = msg.params?.arguments || {};
          try {
            const data = await executeTool(toolName, toolArgs, tokenData);
            return {
              jsonrpc: "2.0",
              id: msg.id,
              result: {
                content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
                isError: false,
              },
            };
          } catch (err) {
            const errorText =
              err instanceof McpStructuredError && err.payload
                ? JSON.stringify({ error: true, mensaje: err.message, ...err.payload }, null, 2)
                : `Error ejecutando ${toolName}: ${err?.message || "Error interno"}`;
            return {
              jsonrpc: "2.0",
              id: msg.id,
              result: {
                content: [{ type: "text", text: errorText }],
                isError: true,
              },
            };
          }
        }

        if (isNotification) return null;

        return {
          jsonrpc: "2.0",
          id: msg.id,
          error: { code: -32601, message: `Método no soportado: ${msg.method}` },
        };
      };

      if (Array.isArray(payload)) {
        const responses = [];
        for (const item of payload) {
          const r = await handleSingleRpc(item);
          if (r) responses.push(r);
        }
        if (responses.length === 0) {
          res.status(202).end();
          return;
        }
        res.status(200).json(responses);
        return;
      }

      const response = await handleSingleRpc(payload);
      if (!response) {
        res.status(202).end();
        return;
      }
      res.status(200).json(response);
      return;
    }

    res.status(404).json({ error: "not_found" });
  }

  async function guardarConfigMcp(data) {
    const ref = db.collection("config").doc("claudeMcpAuth");
    const update = {
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (typeof data?.activo === "boolean") {
      update.activo = data.activo;
    }
    if (typeof data?.permitirEscritura === "boolean") {
      update.permitirEscritura = data.permitirEscritura;
    }
    if (typeof data?.passcode === "string" && data.passcode.trim().length > 0) {
      const limpio = data.passcode.trim();
      if (limpio.length < 8 || limpio.length > 128) {
        throw new Error("La clave MCP debe tener entre 8 y 128 caracteres.");
      }
      const { salt, hash } = hashPasswordScrypt(limpio);
      update.passcodeSalt = salt;
      update.passcodeHash = hash;
      update.passcodeUpdatedAt = new Date().toISOString();
      if (typeof update.activo !== "boolean") update.activo = true;
    }
    await ref.set(update, { merge: true });
    return obtenerEstadoMcp();
  }

  async function obtenerEstadoMcp() {
    const [cfgSnap, tokensSnap] = await Promise.all([
      db.collection("config").doc("claudeMcpAuth").get(),
      db.collection("mcpOAuthTokens").where("revoked", "==", false).get(),
    ]);
    const cfg = cfgSnap.exists ? cfgSnap.data() : {};
    const now = Date.now();
    const sessions = new Set();
    for (const d of tokensSnap.docs) {
      const td = d.data();
      if (td.expiresAt && Number(td.expiresAt) > now) {
        sessions.add(td.sessionId || d.id);
      }
    }
    return {
      activo: cfg.activo !== false,
      permitirEscritura: Boolean(cfg.permitirEscritura === true),
      tieneClave: Boolean(cfg.passcodeHash && cfg.passcodeSalt),
      sesionesActivas: sessions.size,
      ultimoUso: cfg.ultimoUso || null,
      ultimoCambioMcp: cfg.ultimoCambioMcp || null,
      passcodeUpdatedAt: cfg.passcodeUpdatedAt || null,
      herramientas: MCP_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        readOnly: t.annotations?.readOnlyHint !== false,
      })),
    };
  }

  async function revocarSesionesMcp() {
    const snap = await db.collection("mcpOAuthTokens").where("revoked", "==", false).get();
    const batch = db.batch();
    let count = 0;
    for (const docSnap of snap.docs) {
      batch.set(docSnap.ref, { revoked: true, revokedAt: Date.now() }, { merge: true });
      count += 1;
    }
    if (count > 0) await batch.commit();
    return { revocadas: count };
  }

  return {
    handleRequest,
    guardarConfigMcp,
    obtenerEstadoMcp,
    revocarSesionesMcp,
  };
}

module.exports = {
  createMcpHandlers,
  MCP_TOOLS,
  evaluarSaldoPrestamoMcp,
  evaluarCoberturaPagosPrestamoMcp,
  obtenerFechaSaldadoRealMcp,
  movimientoPerteneceAPeriodoPrestamoMcp,
  resolverCuotasPrestamoEnPeriodoMcp,
  asignarPagosACuotasEnPeriodoMcp,
  calcularMontoPresupuestadoPrestamoEnPeriodoMcp,
  construirRubrosPrestamosChecklistMcp,
  planearMoverCuotaPrestamoMcp,
  construirCuotasOcultasChecklistMcp,
  auditarPrestamosYCuotasMcp,
};
