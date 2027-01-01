// Servidor MCP remoto (Streamable HTTP + OAuth 2.1 con PKCE) de SOLO LECTURA
// para conectar SmartFinance en tiempo real con Claude (web, escritorio y móvil).

const crypto = require("crypto");

const ALLOWED_EMAIL = "iventuramena@gmail.com";
const MCP_PROTOCOL_VERSIONS = ["2025-03-26", "2024-11-05"];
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
      parsed.pathname === "/api/mcp/auth_callback"
    ) {
      return true;
    }
    // Permite pruebas locales con MCP Inspector o Claude Desktop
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
  for (const m of movimientos || []) {
    const monto = Number(m.amount) || 0;
    if (m.cuentaId === cuenta.id) {
      if (m.type === "Ingreso") saldo += monto;
      else if (m.type === "Gasto") saldo -= monto;
    }
    if (m.type === "Transferencia") {
      if (m.cuentaDestinoId === cuenta.id) saldo += monto;
      if (m.cuentaOrigenId === cuenta.id) saldo -= monto;
    }
  }
  for (const p of prestamos || []) {
    if (p?.cuentaDesembolsoId === cuenta.id && Number(p.montoAprobado || p.monto) > 0 && p.sumarDesembolsoACuenta) {
      saldo += Number(p.montoAprobado || p.monto) || 0;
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

// --- Definición de herramientas MCP de SOLO LECTURA ---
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
];

function createMcpHandlers({ db, FieldValue }) {
  async function getAll(col) {
    const snap = await db.collection(col).get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async function executeTool(name, rawArgs) {
    const args = rawArgs && typeof rawArgs === "object" ? rawArgs : {};
    const hoy = fechaActualRD();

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

    // Actualiza último uso sin bloquear la respuesta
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
  }) {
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
    <div class="badge">SOLO LECTURA · OAUTH 2.1</div>
    <h1>Conectar SmartFinance con ${escapeHtml(clientName || "Claude")}</h1>
    <p><strong>${escapeHtml(clientName || "Claude")}</strong> solicita acceso de <strong>solo lectura</strong> a tus cuentas, tarjetas, combustible y movimientos de SmartFinance.</p>
    <div class="box">
      • Cuenta propietaria: <strong>${escapeHtml(ALLOWED_EMAIL)}</strong><br />
      • Permiso solicitado: <strong>${escapeHtml(scope || "finance:read")}</strong><br />
      • Nunca podrá modificar ni borrar tus datos.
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
      <button type="submit">Autorizar acceso de solo lectura</button>
    </form>`
    }
    <div class="foot">Puedes revocar el acceso en cualquier momento desde Configuración.</div>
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
        scopes_supported: ["finance:read"],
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
        scopes_supported: ["finance:read"],
      });
      return;
    }

    // 3. RFC 7591: Dynamic Client Registration (usado automáticamente por Claude)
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

    // 4. OAuth 2.1 Authorization Endpoint (GET muestra pantalla de consentimiento; POST valida clave y emite code)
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
          })
        );
        return;
      }

      // POST /oauth/authorize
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

    // 5. OAuth 2.1 Token Endpoint (authorization_code con PKCE S256 + refresh_token con rotación)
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

        // Rotación segura de refresh_token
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
        // Modo stateless Streamable HTTP: no requiere canal SSE abierto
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

        // Notificaciones (sin id) no devuelven cuerpo JSON-RPC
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
                version: "1.0.0",
              },
              instructions:
                "Servidor de solo lectura de SmartFinance (moneda principal DOP / RD$, zona horaria America/Santo_Domingo). Usa estas herramientas para responder preguntas financieras en tiempo real con cifras exactas.",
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
            const data = await executeTool(toolName, toolArgs);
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
      tieneClave: Boolean(cfg.passcodeHash && cfg.passcodeSalt),
      sesionesActivas: sessions.size,
      ultimoUso: cfg.ultimoUso || null,
      passcodeUpdatedAt: cfg.passcodeUpdatedAt || null,
      herramientas: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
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
