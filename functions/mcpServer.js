// Servidor MCP remoto (Streamable HTTP + OAuth 2.1 con PKCE) de SOLO LECTURA
// para conectar SmartFinance en tiempo real con Claude (web, escritorio y móvil).

const crypto = require("crypto");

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
      saldo -= monto;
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

function calcularFechaPagoTarjetaSimple(tarjeta, fechaConsumoStr) {
  const diaCorte = parseInt(tarjeta?.diaCorte, 10);
  const diaPago = parseInt(tarjeta?.diaPago, 10);
  if (!diaCorte || !diaPago || !isValidYmd(fechaConsumoStr)) return null;
  const [y, m, d] = fechaConsumoStr.split("-").map(Number);
  let corteYear = y;
  let corteMonth = m;
  if (d > diaCorte) {
    corteMonth += 1;
    if (corteMonth > 12) {
      corteMonth = 1;
      corteYear += 1;
    }
  }
  let pagoYear = corteYear;
  let pagoMonth = corteMonth;
  if (diaPago <= diaCorte) {
    pagoMonth += 1;
    if (pagoMonth > 12) {
      pagoMonth = 1;
      pagoYear += 1;
    }
  }
  const maxDay = new Date(pagoYear, pagoMonth, 0).getDate();
  const day = Math.min(diaPago, maxDay);
  return `${pagoYear}-${String(pagoMonth).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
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
    name: "consultar_tarjetas_credito",
    description:
      "Lista las tarjetas de crédito activas con su banco, día de corte, día de pago, límite, saldo reportado y consumos acumulados en el mes actual.",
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
      "Consulta el presupuesto de una quincena (Q1 o Q2) y el estado del checklist de pagos (qué rubros, contratos, préstamos y tarjetas están pagados o pendientes), junto con sus claves exactas para editar o marcar pagos.",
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
      "Coloca o actualiza montos en el presupuesto anual de SmartFinance por año, mes (1-12) y quincena (Q1 o Q2). Soporta actualizar una categoría o varios rubros en lote, así como sobrescribir el presupuesto de una tarjeta, contrato o préstamo. Requiere permiso de escritura MCP.",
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
        monto: { type: "number", exclusiveMinimum: 0, description: "Monto pagado en RD$ (opcional; si no se indica usa el presupuestado)." },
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
          description: "Si es true (por defecto al marcar pagado), crea también el movimiento en 'movimientos'.",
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
          enum: ["Pago", "Vencimiento", "Recordatorio", "Mantenimiento", "Otro"],
          description: "Tipo de evento (por defecto 'Pago').",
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
      "Consulta en modo solo lectura el catálogo de productos y precios de SmartFinance. Permite buscar por nombre (coincidencia parcial), filtrar por categoría y limitar resultados, devolviendo ID, nombre, precio, unidad, proveedor/tienda, existencia actual y demás datos guardados.",
    inputSchema: {
      type: "object",
      properties: {
        nombre: { type: "string", description: "Texto parcial para buscar por nombre, tienda, proveedor o código de barras (opcional)." },
        categoria: { type: "string", description: "Filtrar por categoría del catálogo (opcional)." },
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

function createMcpHandlers({ db, FieldValue }) {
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
        movsMes.filter((m) => m.type === "Gasto").reduce((a, m) => a + (Number(m.amount) || 0), 0) * 100
      ) / 100;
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
            .filter((m) => m.type === "Gasto" && m.tarjetaId === t.id)
            .reduce((a, m) => a + (Number(m.amount) || 0), 0);
          return {
            nombre: t.alias || t.nombre || "Tarjeta",
            banco: t.entidadName || t.banco || "",
            diaCorte: t.fechaCorte || null,
            diaPago: t.fechaPago || null,
            consumosMes: Math.round(consumosMes * 100) / 100,
            limite: Number(t.limite) || null,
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

    if (name === "consultar_tarjetas_credito") {
      const mesObjetivo = isValidYm(args.mes) ? args.mes : hoy.mesPrefix;
      const [tarjetas, movimientos] = await Promise.all([getAll("tarjetas"), getAll("movimientos")]);
      const movsMes = movimientos.filter((m) => String(m.date || "").startsWith(mesObjetivo));

      const lista = tarjetas
        .filter((t) => t.estado !== "Cancelada")
        .map((t) => {
          const consumos = movsMes.filter((m) => m.type === "Gasto" && m.tarjetaId === t.id);
          const totalConsumos = Math.round(consumos.reduce((a, m) => a + (Number(m.amount) || 0), 0) * 100) / 100;
          const diasParaPago = diasHastaDiaMes(t.fechaPago, hoy);
          const diasParaCorte = diasHastaDiaMes(t.fechaCorte, hoy);
          return {
            nombre: t.alias || t.nombre || "Tarjeta",
            banco: t.entidadName || t.banco || "",
            estado: t.estado || "Activa",
            diaCorte: t.fechaCorte || null,
            diasParaCorte,
            diaPago: t.fechaPago || null,
            diasParaPago,
            limite: Number(t.limite) || null,
            saldoActualReportado: Number(t.saldoActual) || 0,
            pagoMinimo: Number(t.pagoMinimo) || 0,
            consumosEnMes: totalConsumos,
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
      const gastos = movimientos.filter((m) => {
        if (m.type !== "Gasto") return false;
        const fecha = String(m.date || "");
        if (mes) return fecha.startsWith(mes);
        if (desde && fecha < desde) return false;
        if (hasta && fecha > hasta) return false;
        return true;
      });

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
        categorias,
      };
    }

    if (name === "consultar_obligaciones_y_pagos") {
      const ventanaDias = Math.min(Math.max(parseInt(args.ventanaDias, 10) || 15, 1), 60);
      const [prestamos, contratos, membresias, seguros, tarjetas] = await Promise.all([
        getAll("prestamos"),
        getAll("contratos"),
        getAll("membresias"),
        getAll("seguros"),
        getAll("tarjetas"),
      ]);

      const proximosPagos = [];

      const prestamosActivos = prestamos
        .filter((p) => p.estado === "Activo")
        .map((p) => {
          const diaPago =
            p.diaPago || (typeof p.fechaInicio === "string" && p.fechaInicio.split("-")[2] ? parseInt(p.fechaInicio.split("-")[2], 10) : null);
          const dias = diasHastaDiaMes(diaPago, hoy);
          const item = {
            nombre: p.nombre || p.numero || p.entidadName || "Préstamo",
            entidad: p.entidadName || "",
            cuota: Number(p.cuotaMensual || p.cuota) || 0,
            diaPago,
            diasRestantes: dias,
          };
          if (dias != null && dias <= ventanaDias) {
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

      for (const t of tarjetas.filter((x) => x.estado !== "Cancelada")) {
        const dias = diasHastaDiaMes(t.fechaPago, hoy);
        if (dias != null && dias <= ventanaDias) {
          proximosPagos.push({
            tipo: "Tarjeta de crédito",
            nombre: t.alias || t.nombre || "Tarjeta",
            diaPago: t.fechaPago || null,
            diasRestantes: dias,
            pagoMinimo: Number(t.pagoMinimo) || 0,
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

      const [presSnap, checkSnap, categoriasGasto, contratos, prestamos, tarjetas] = await Promise.all([
        db.collection("presupuestos").doc(String(periodo.year)).get(),
        db.collection("checklistPagos").doc(periodo.periodoKey).get(),
        getAll("categoriasGasto"),
        getAll("contratos"),
        getAll("prestamos"),
        getAll("tarjetas"),
      ]);

      const presupuesto = presSnap.exists ? presSnap.data() || {} : {};
      const checkItems = checkSnap.exists ? checkSnap.data()?.items || {} : {};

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
          metodoPago: saved.metodoPago || null,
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

      for (const p of prestamos) {
        if (p.estado === "Pagado" || p.estado === "Cancelado") continue;
        const itemKey = `prestamo-${p.id}`;
        const saved = checkItems[itemKey] || {};
        if (saved.eliminado === true) continue;
        const montoOv = p.presupuestoOverrides?.[ovKey];
        const monto = montoOv != null ? Number(montoOv) : Number(p.cuota || 0);
        if (monto <= 0 && !saved.pagado) continue;
        rubrosPresupuesto.push({
          itemKey,
          tipo: "prestamo",
          nombre: p.concepto || p.numero || p.entidadName || "Préstamo",
          montoPresupuestado: Math.round(monto * 100) / 100,
          pagado: Boolean(saved.pagado),
          montoPagado: saved.pagado ? Number(saved.montoPagado ?? monto) : 0,
          metodoPago: saved.metodoPago || p.metodoPago || null,
        });
      }

      for (const t of tarjetas) {
        if (t.estado === "Cancelada" || t.estado === "Inactiva") continue;
        const itemKey = `tarjeta-${t.id}-rd-${periodo.year}-${periodo.month}`;
        const saved = checkItems[itemKey] || {};
        if (saved.eliminado === true) continue;
        const montoOv = t.presupuestoOverrides?.[`${ovKey}-RD`] ?? t.presupuestoOverrides?.[ovKey];
        const monto = montoOv != null ? Number(montoOv) : 0;
        if (monto <= 0 && !saved.pagado) continue;
        rubrosPresupuesto.push({
          itemKey,
          tipo: "tarjeta",
          nombre: `Pago de tarjeta · ${t.alias || t.nombre || "Tarjeta"}`,
          montoPresupuestado: Math.round(monto * 100) / 100,
          pagado: Boolean(saved.pagado),
          montoPagado: saved.pagado ? Number(saved.montoPagado ?? monto) : 0,
          metodoPago: saved.metodoPago || t.metodoPago || null,
        });
      }

      const totalPresupuestado = Math.round(
        rubrosPresupuesto.reduce((a, r) => a + (r.montoPresupuestado || 0), 0) * 100
      ) / 100;
      const totalPagado = Math.round(
        rubrosPresupuesto.filter((r) => r.pagado).reduce((a, r) => a + (r.montoPagado || r.montoPresupuestado || 0), 0) * 100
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
        pendientes: rubrosPresupuesto.filter((r) => !r.pagado),
        pagados: rubrosPresupuesto.filter((r) => r.pagado),
        categoriasDisponibles: categoriasGasto.map((c) => c.nombre).filter(Boolean).sort(),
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

      const [presSnap, checkSnap, categoriasGasto, contratos, prestamos, tarjetas, cuentas] = await Promise.all([
        db.collection("presupuestos").doc(String(periodo.year)).get(),
        db.collection("checklistPagos").doc(periodo.periodoKey).get(),
        getAll("categoriasGasto"),
        getAll("contratos"),
        getAll("prestamos"),
        getAll("tarjetas"),
        getAll("cuentas"),
      ]);

      const presupuesto = presSnap.exists ? presSnap.data() || {} : {};
      const checkItems = checkSnap.exists ? checkSnap.data()?.items || {} : {};
      const ovKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;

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
          resolved = {
            itemKey: query,
            tipo: "prestamo",
            nombre: p.concepto || p.numero || p.entidadName || "Préstamo",
            montoDefault: Number(p.presupuestoOverrides?.[ovKey] ?? p.cuota ?? 0),
            category: "Pago de préstamo",
            prestamoId: p.id,
            prestamoNumero: p.numero || "",
            entidadId: p.entidadId || null,
            entidadName: p.entidadName || "",
            metodoDefault: p.metodoPago || "Transferencia",
          };
        }
      } else if (query.startsWith("tarjeta-")) {
        const t = tarjetas.find((x) => query.startsWith(`tarjeta-${x.id}-`));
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
          resolved = {
            itemKey: `prestamo-${p.id}`,
            tipo: "prestamo",
            nombre: p.concepto || p.numero || p.entidadName || "Préstamo",
            montoDefault: Number(p.presupuestoOverrides?.[ovKey] ?? p.cuota ?? 0),
            category: "Pago de préstamo",
            prestamoId: p.id,
            prestamoNumero: p.numero || "",
            entidadId: p.entidadId || null,
            entidadName: p.entidadName || "",
            metodoDefault: p.metodoPago || "Transferencia",
          };
        }
      }
      if (!resolved) {
        const t = findByIdOrName(
          tarjetas.filter((x) => x.estado !== "Cancelada" && x.estado !== "Inactiva"),
          query,
          ["alias", "nombre", "banco", "entidadName"]
        );
        if (t) {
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
      const fechaPagoTarjeta = usaTarjetaCredito ? calcularFechaPagoTarjetaSimple(tarjetaPagoSel, fecha) : null;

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
          monedaTarjeta: usaTarjetaCredito ? "RDS" : null,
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
                montoPagado: montoFinal,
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
        `Pagado en checklist (${periodo.periodoKey}): ${resolved.nombre} (${fmtRD(montoFinal)})`
      );

      return {
        ok: true,
        periodoKey: periodo.periodoKey,
        itemKey: resolved.itemKey,
        nombre: resolved.nombre,
        pagado: true,
        montoPagado: montoFinal,
        montoFormateado: fmtRD(montoFinal),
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
      const allowedTipos = new Set(["Pago", "Vencimiento", "Recordatorio", "Mantenimiento", "Otro"]);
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

    if (name === "consultar_catalogo_productos") {
      const nombreQ = normalizarTexto(args.nombre || "");
      const categoriaQ = normalizarTexto(args.categoria || "");
      const limite = Math.min(Math.max(parseInt(args.limite, 10) || 20, 1), 50);

      const productos = await getAll("productos");
      productos.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "es"));

      const categoriasDisponibles = Array.from(
        new Set(productos.map((p) => String(p.category || "").trim()).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b, "es"));

      const filtrados = productos.filter((p) => {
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

      const items = filtrados.slice(0, limite).map((p) => {
        const precioNum = p.price != null && Number.isFinite(Number(p.price)) ? Number(p.price) : null;
        return {
          id: p.id,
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
          proteinaPor100g: p.proteinaPor100g != null ? Number(p.proteinaPor100g) : null,
          seguimientoInventario: Boolean(p.seguimiento),
          existenciaActual: calcularExistenciaActualProducto(p, hoy.fechaStr),
          unidadesPorPaquete: p.unidadesPorPaquete != null ? Number(p.unidadesPorPaquete) : null,
          consumoDiario: p.consumoDiario != null ? Number(p.consumoDiario) : null,
          diasAviso: p.diasAviso != null ? Number(p.diasAviso) : null,
          pedidoAutomatico: Boolean(p.pedidoAutomatico),
        };
      });

      return {
        fechaReferenciaRD: hoy.fechaStr,
        filtrosAplicados: {
          nombre: sanitizeText(args.nombre, 100) || null,
          categoria: sanitizeText(args.categoria, 80) || null,
          limite,
        },
        totalCatalogo: productos.length,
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

      if (noEncontrados.length > 0 || sinPrecio.length > 0) {
        const partes = [];
        if (noEncontrados.length > 0) {
          partes.push(`Productos no encontrados en el catálogo: ${noEncontrados.join(", ")}`);
        }
        if (sinPrecio.length > 0) {
          partes.push(
            `Productos sin precio válido registrado: ${sinPrecio.map((x) => `${x.nombre} (${x.id})`).join(", ")}`
          );
        }
        throw new Error(`No se creó la orden de compra porque faltan datos en el catálogo. ${partes.join(". ")}.`);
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
                "Servidor MCP de SmartFinance (moneda principal DOP / RD$, zona horaria America/Santo_Domingo). Permite consultar en tiempo real saldos, tarjetas, presupuesto, checklist y movimientos; y cuando el usuario activa la escritura en Configuración, también permite registrar gastos rápidos, ingresos, combustible, actualizar el presupuesto, marcar pagos en el checklist y crear recordatorios. Nunca elimina datos. Antes de marcar un pago en el checklist o editar presupuesto, consulta primero consultar_presupuesto_y_checklist si tienes dudas sobre el nombre exacto.",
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
            return {
              jsonrpc: "2.0",
              id: msg.id,
              result: {
                content: [{ type: "text", text: `Error ejecutando ${toolName}: ${err?.message || "Error interno"}` }],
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

module.exports = { createMcpHandlers, MCP_TOOLS };
