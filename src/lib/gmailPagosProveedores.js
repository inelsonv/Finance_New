// Escáner y parser de notificaciones de pago enviadas por proveedores de servicios
// (CORAASAN, Claro, aseguradoras, electricidad, internet, etc.) directamente desde Gmail API v1.

import { clasificarFecha, fechaStrEnZona } from "./quincenaConfig";
import { calcularPeriodoPagoTarjeta } from "./tarjetaCiclos";
import {
  obtenerCuotasSeguroActivas,
  periodoDeFechaCuota,
  construirPlanCuotasActualizado,
  construirPlanCuotasCarnetActualizado,
  checklistKeyCuotaSeguro,
} from "./seguroCuotas";
import {
  addMovimiento,
  setChecklistItem,
  updateContrato,
  updateSeguro,
  updateCategoriaGasto,
  uploadSeguroCarnetImage,
} from "./db";

const GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

export const PRESETS_PROVEEDOR_EMAIL = [
  {
    id: "coraasan",
    label: "CORAASAN (Agua)",
    remitente: "coraasan",
    palabrasClave: "pago, recibo, comprobante, transaccion exitosa, pagada",
    usarMontoCorreo: true,
  },
  {
    id: "claro",
    label: "Claro RD (Móvil / Internet)",
    remitente: "claro",
    palabrasClave: "pago recibido, pago aplicado, recibo de pago, comprobante, gracias por tu pago",
    usarMontoCorreo: true,
  },
  {
    id: "seguros-pepin",
    label: "Seguros Pepín",
    remitente: "pepin",
    palabrasClave: "pago, recibo, marbete, carnet, poliza, cuota, comprobante",
    usarMontoCorreo: false,
  },
  {
    id: "electricidad",
    label: "EDESUR / EDEESTE / EDENORTE",
    remitente: "edesur, edeeste, edenorte",
    palabrasClave: "pago recibido, comprobante, recibo de pago, pago aplicado",
    usarMontoCorreo: true,
  },
  {
    id: "altice",
    label: "Altice",
    remitente: "altice",
    palabrasClave: "pago recibido, comprobante, recibo, gracias por su pago",
    usarMontoCorreo: true,
  },
];

export const PALABRAS_EXCLUIR_DEFAULT = [
  "aviso de corte",
  "factura disponible",
  "estado de cuenta disponible",
  "recordatorio de pago",
  "proxima a vencer",
  "próxima a vencer",
];

function normalizarTexto(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function splitListaComas(raw) {
  return String(raw || "")
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function decodeBase64Url(data) {
  if (!data || typeof data !== "string") return "";
  try {
    const base64 = data.replace(/-/g, "+").replace(/_/g, "/");
    const pad = base64.length % 4 ? "=".repeat(4 - (base64.length % 4)) : "";
    const binary = atob(base64 + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    return "";
  }
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extraerCuerpoYAdjuntos(payload) {
  const textosPlanos = [];
  const textosHtml = [];
  const adjuntos = [];

  const recorrer = (part) => {
    if (!part) return;
    const mime = String(part.mimeType || "").toLowerCase();
    const filename = String(part.filename || "").trim();

    if (filename && part.body?.attachmentId) {
      adjuntos.push({
        filename,
        mimeType: mime || "application/octet-stream",
        attachmentId: part.body.attachmentId,
        size: Number(part.body.size) || 0,
        esImagen: mime.startsWith("image/"),
        esPdf: mime === "application/pdf" || filename.toLowerCase().endsWith(".pdf"),
      });
    } else if (mime === "text/plain" && part.body?.data) {
      textosPlanos.push(decodeBase64Url(part.body.data));
    } else if (mime === "text/html" && part.body?.data) {
      textosHtml.push(stripHtml(decodeBase64Url(part.body.data)));
    }

    if (Array.isArray(part.parts)) {
      for (const child of part.parts) recorrer(child);
    }
  };

  recorrer(payload);
  const cuerpo = textosPlanos.length > 0 ? textosPlanos.join("\n") : textosHtml.join("\n");
  return { cuerpo: cuerpo.trim(), adjuntos };
}

function parseNumeroMonto(rawStr) {
  if (!rawStr) return null;
  const cleaned = String(rawStr).replace(/\s+/g, "").trim();
  if (!cleaned) return null;

  // Caso formato europeo/latino: 1.450,50
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(cleaned)) {
    const val = parseFloat(cleaned.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : null;
  }
  // Caso 1450,50
  if (/^\d+,\d{1,2}$/.test(cleaned)) {
    const val = parseFloat(cleaned.replace(",", "."));
    return Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : null;
  }
  // Caso estándar RD/US: 1,450.50 o 1450.50 o 1,450
  const standard = cleaned.replace(/,/g, "");
  const val = parseFloat(standard);
  return Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : null;
}

/**
 * Extrae el monto más probable de un correo de confirmación de pago.
 */
export function extraerMontoDeTextoCorreo(texto, montoReferencia = null) {
  const src = String(texto || "");
  if (!src) return { monto: null, moneda: "RDS" };

  const patronesPrioritarios = [
    /(?:monto(?:\s+pagado|\s+aplicado|\s+total)?|total(?:\s+pagado|\s+a\s+pagar)?|importe|valor(?:\s+pagado)?|pago\s+de)\s*[:\-]?\s*(RD\$|DOP|US\$|USD|\$)?\s*([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{1,2})|[0-9]+(?:[.,][0-9]{1,2})?)/gi,
    /(RD\$|DOP|US\$|USD|\$)\s*([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{1,2})|[0-9]+(?:[.,][0-9]{1,2})?)/gi,
  ];

  const candidatos = [];
  for (let pIdx = 0; pIdx < patronesPrioritarios.length; pIdx++) {
    const regex = patronesPrioritarios[pIdx];
    let match;
    while ((match = regex.exec(src)) !== null) {
      const simbolo = String(match[1] || "").toUpperCase();
      const monto = parseNumeroMonto(match[2]);
      if (!monto || monto < 10 || monto > 5000000) continue;
      const moneda = simbolo === "US$" || simbolo === "USD" ? "USD" : "RDS";
      candidatos.push({ monto, moneda, prioridad: pIdx });
    }
  }

  if (candidatos.length === 0) return { monto: null, moneda: "RDS" };

  // Si tenemos montoReferencia (ej. monto estimado del servicio), preferimos el candidato
  // más cercano dentro de un margen razonable (35%), priorizando patrones etiquetados.
  const ref = Number(montoReferencia) || 0;
  if (ref > 0) {
    const cercanos = candidatos
      .map((c) => ({ ...c, diffRatio: Math.abs(c.monto - ref) / ref }))
      .filter((c) => c.diffRatio <= 0.45)
      .sort((a, b) => a.diffRatio - b.diffRatio || a.prioridad - b.prioridad);
    if (cercanos.length > 0) {
      return { monto: cercanos[0].monto, moneda: cercanos[0].moneda };
    }
  }

  candidatos.sort((a, b) => a.prioridad - b.prioridad);
  return { monto: candidatos[0].monto, moneda: candidatos[0].moneda };
}

function obtenerHeader(headers, name) {
  const target = name.toLowerCase();
  const h = (headers || []).find((x) => String(x?.name || "").toLowerCase() === target);
  return h?.value || "";
}

function fechaCorreoYMD(internalDateMs, dateHeader) {
  const ms = Number(internalDateMs);
  if (Number.isFinite(ms) && ms > 0) {
    return fechaStrEnZona(new Date(ms));
  }
  if (dateHeader) {
    const parsed = new Date(dateHeader);
    if (!Number.isNaN(parsed.getTime())) {
      return fechaStrEnZona(parsed);
    }
  }
  return fechaStrEnZona(new Date());
}

async function gmailFetchJson(accessToken, path) {
  const res = await fetch(`${GMAIL_API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401 || res.status === 403) {
    const err = new Error("Tu sesión de Gmail expiró o requiere permiso de lectura.");
    err.status = res.status;
    throw err;
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Error de Gmail (${res.status}): ${txt.slice(0, 140)}`);
  }
  return res.json();
}

export async function descargarAdjuntoGmailComoDataUrl(
  accessToken,
  messageId,
  attachmentId,
  mimeType = "image/jpeg"
) {
  const data = await gmailFetchJson(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`
  );
  if (!data?.data) {
    throw new Error("El adjunto del correo está vacío.");
  }
  const base64 = String(data.data).replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4 ? "=".repeat(4 - (base64.length % 4)) : "";
  return `data:${mimeType};base64,${base64}${pad}`;
}

function construirQueryGmailParaRegla(regla, diasAtras = 45) {
  const remitentes = splitListaComas(regla?.remitente);
  const dias = Math.min(Math.max(parseInt(diasAtras, 10) || 45, 7), 180);
  const partes = [`newer_than:${dias}d`];
  if (remitentes.length === 1) {
    partes.push(`from:(${remitentes[0]})`);
  } else if (remitentes.length > 1) {
    partes.push(`from:(${remitentes.join(" OR ")})`);
  } else {
    const kw = splitListaComas(regla?.palabrasClave).slice(0, 4);
    if (kw.length > 0) {
      partes.push(`(${kw.map((k) => `"${k}"`).join(" OR ")})`);
    }
  }
  return partes.join(" ");
}

function evaluarCoincidenciaRegla(correo, regla) {
  const textoCompleto = normalizarTexto(`${correo.from} ${correo.subject} ${correo.snippet} ${correo.cuerpo}`);
  const remitenteNorm = normalizarTexto(correo.from);
  const remitentes = splitListaComas(regla?.remitente).map(normalizarTexto);

  if (remitentes.length > 0) {
    const matchRemitente = remitentes.some((r) => remitenteNorm.includes(r) || textoCompleto.includes(r));
    if (!matchRemitente) return { coincide: false, motivo: "remitente" };
  }

  const palabrasClave = splitListaComas(regla?.palabrasClave).map(normalizarTexto);
  if (palabrasClave.length > 0) {
    const matchClave = palabrasClave.some((kw) => textoCompleto.includes(kw));
    if (!matchClave) return { coincide: false, motivo: "palabrasClave" };
  }

  // Si coincide una frase de aviso de factura/corte SIN ninguna confirmación clara de pago, se descarta
  const asuntoYSnippet = normalizarTexto(`${correo.subject} ${correo.snippet}`);
  const tieneAvisoNoPagado = PALABRAS_EXCLUIR_DEFAULT.some((ex) => asuntoYSnippet.includes(normalizarTexto(ex)));
  const tieneConfirmacionFuerte =
    /(pago recibido|pago aplicado|pago exitoso|transaccion exitosa|gracias por tu pago|gracias por su pago|recibo de pago|comprobante de pago|factura pagada|marbete|carnet)/i.test(
      asuntoYSnippet
    );

  if (tieneAvisoNoPagado && !tieneConfirmacionFuerte) {
    return { coincide: false, motivo: "avisoNoPagado" };
  }

  return { coincide: true };
}

function diferenciaDiasYMD(fechaA, fechaB) {
  if (!fechaA || !fechaB) return 999;
  const a = new Date(`${fechaA}T12:00:00Z`).getTime();
  const b = new Date(`${fechaB}T12:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.abs(Math.round((a - b) / 86400000));
}

function elegirCuotaObjetivoSeguro(seguro, fechaCorreo) {
  const cuotas = obtenerCuotasSeguroActivas(seguro);
  if (cuotas.length === 0) return null;
  const pendientes = cuotas.filter((c) => !c.pagada);
  if (pendientes.length === 0) return null;
  // Prefiere la cuota pendiente más cercana a la fecha del correo
  const ordenadas = [...pendientes].sort(
    (a, b) =>
      diferenciaDiasYMD(a.fechaVencimiento, fechaCorreo) -
      diferenciaDiasYMD(b.fechaVencimiento, fechaCorreo)
  );
  return ordenadas[0];
}

/**
 * Prueba una sola regla contra Gmail en vivo (útil en el formulario al configurar un proveedor).
 */
export async function probarReglaGmail(accessToken, regla, montoReferencia = null, diasAtras = 60) {
  const q = construirQueryGmailParaRegla(regla, diasAtras);
  const lista = await gmailFetchJson(
    accessToken,
    `/messages?q=${encodeURIComponent(q)}&maxResults=12`
  );
  const ids = (lista?.messages || []).map((m) => m.id).filter(Boolean);
  const encontrados = [];

  for (const id of ids) {
    const msg = await gmailFetchJson(accessToken, `/messages/${encodeURIComponent(id)}?format=full`);
    const headers = msg?.payload?.headers || [];
    const { cuerpo, adjuntos } = extraerCuerpoYAdjuntos(msg?.payload);
    const correo = {
      id: msg.id,
      from: obtenerHeader(headers, "From"),
      subject: obtenerHeader(headers, "Subject") || "(Sin asunto)",
      date: fechaCorreoYMD(msg.internalDate, obtenerHeader(headers, "Date")),
      snippet: msg.snippet || "",
      cuerpo,
      adjuntos,
    };
    if (!evaluarCoincidenciaRegla(correo, regla).coincide) continue;
    const { monto, moneda } = extraerMontoDeTextoCorreo(
      `${correo.subject}\n${correo.snippet}\n${correo.cuerpo}`,
      montoReferencia
    );
    encontrados.push({
      ...correo,
      montoExtraido: monto,
      monedaExtraida: moneda,
    });
    if (encontrados.length >= 5) break;
  }

  return encontrados;
}

/**
 * Escanea Gmail para todos los contratos/servicios y seguros con detección por correo activa.
 */
export async function buscarPagosProveedoresEnGmail({
  accessToken,
  contratos = [],
  seguros = [],
  categoriasGasto = [],
  tarjetas = [],
  movimientos = [],
  diasAtras = 45,
}) {
  const reglasActivas = [];

  for (const c of contratos || []) {
    if (c.estado !== "Activo") continue;
    const cfg = c.autoPagoCorreo;
    if (!cfg?.activo) continue;
    if (!String(cfg.remitente || "").trim() && !String(cfg.palabrasClave || "").trim()) continue;
    reglasActivas.push({
      tipoOrigen: "contrato",
      origenId: c.id,
      nombre: c.nombre,
      entidadId: c.entidadId || null,
      entidadName: c.entidadName || "",
      montoDefault: Number(c.montoEstimado) || 0,
      metodoPago: c.metodoPago || (c.tarjetaId ? "Tarjeta de crédito" : "Transferencia"),
      tarjetaId: c.tarjetaId || null,
      tarjetaNombre: c.tarjetaNombre || "",
      regla: cfg,
      item: c,
    });
  }

  for (const s of seguros || []) {
    if (s.estado === "Cancelado") continue;
    const cfg = s.autoPagoCorreo;
    if (!cfg?.activo) continue;
    if (!String(cfg.remitente || "").trim() && !String(cfg.palabrasClave || "").trim()) continue;
    const plan = s.planCuotas?.activo ? s.planCuotas : null;
    reglasActivas.push({
      tipoOrigen: "seguro",
      origenId: s.id,
      nombre: s.nombre || s.entidadName || "Seguro",
      entidadId: s.entidadId || null,
      entidadName: s.entidadName || "",
      montoDefault: Number(plan?.montoCuota || s.primaMonto) || 0,
      metodoPago:
        plan?.metodoPago ||
        (plan?.tarjetaId ? "Tarjeta de crédito" : "Transferencia"),
      tarjetaId: plan?.tarjetaId || null,
      tarjetaNombre: plan?.tarjetaNombre || "",
      regla: cfg,
      item: s,
    });
  }

  for (const cat of categoriasGasto || []) {
    if (!cat?.id || !cat?.nombre) continue;
    const cfg = cat.autoPagoCorreo;
    if (!cfg?.activo) continue;
    if (!String(cfg.remitente || "").trim() && !String(cfg.palabrasClave || "").trim()) continue;

    // Resuelve tarjeta vinculada si el método de pago de la categoría o la regla apunta a una tarjeta
    let tarjetaId = cfg.tarjetaId || null;
    let tarjetaNombre = cfg.tarjetaNombre || "";
    let metodoPago = cfg.metodoPago || cat.metodoPagoDefault || "Transferencia";
    if (!tarjetaId && metodoPago) {
      const mLower = String(metodoPago).toLowerCase();
      const matchT = (tarjetas || []).find((t) => {
        if (t.estado === "Cancelada") return false;
        const nom = (t.alias || t.nombre || "").toLowerCase();
        return nom && (mLower === nom || mLower.includes(nom));
      });
      if (matchT) {
        tarjetaId = matchT.id;
        tarjetaNombre = matchT.alias || matchT.nombre || "Tarjeta";
        metodoPago = "Tarjeta de crédito";
      }
    }

    reglasActivas.push({
      tipoOrigen: "categoria",
      origenId: cat.id,
      nombre: cat.nombre,
      entidadId: cat.entidadId || null,
      entidadName: cat.entidadName || "",
      montoDefault: Number(cfg.montoEstimado) || 0,
      metodoPago,
      tarjetaId,
      tarjetaNombre,
      regla: cfg,
      item: cat,
    });
  }

  if (reglasActivas.length === 0) {
    return { reglasActivasCount: 0, detecciones: [], yaProcesadosCount: 0 };
  }

  // Conjunto de messageIds ya procesados (en movimientos y en cada servicio/seguro)
  const gmailIdsProcesados = new Set();
  for (const m of movimientos || []) {
    if (m.gmailMessageId) gmailIdsProcesados.add(m.gmailMessageId);
  }
  for (const r of reglasActivas) {
    const prevIds = Array.isArray(r.regla?.mensajesProcesados) ? r.regla.mensajesProcesados : [];
    for (const id of prevIds) gmailIdsProcesados.add(id);
  }

  // Cache de mensajes descargados para no pedir el mismo correo dos veces si varias reglas lo devuelven
  const msgCache = new Map();
  const detecciones = [];
  let yaProcesadosCount = 0;

  for (const target of reglasActivas) {
    const q = construirQueryGmailParaRegla(target.regla, diasAtras);
    const lista = await gmailFetchJson(
      accessToken,
      `/messages?q=${encodeURIComponent(q)}&maxResults=15`
    );
    const ids = (lista?.messages || []).map((m) => m.id).filter(Boolean);

    for (const id of ids) {
      if (gmailIdsProcesados.has(id)) {
        yaProcesadosCount += 1;
        continue;
      }

      let correo = msgCache.get(id);
      if (!correo) {
        const msg = await gmailFetchJson(
          accessToken,
          `/messages/${encodeURIComponent(id)}?format=full`
        );
        const headers = msg?.payload?.headers || [];
        const { cuerpo, adjuntos } = extraerCuerpoYAdjuntos(msg?.payload);
        correo = {
          id: msg.id,
          from: obtenerHeader(headers, "From"),
          subject: obtenerHeader(headers, "Subject") || "(Sin asunto)",
          date: fechaCorreoYMD(msg.internalDate, obtenerHeader(headers, "Date")),
          snippet: msg.snippet || "",
          cuerpo,
          adjuntos,
        };
        msgCache.set(id, correo);
      }

      if (!evaluarCoincidenciaRegla(correo, target.regla).coincide) continue;

      const cuotaSeguro =
        target.tipoOrigen === "seguro"
          ? elegirCuotaObjetivoSeguro(target.item, correo.date)
          : null;
      const montoRef =
        target.tipoOrigen === "seguro" && cuotaSeguro
          ? Number(cuotaSeguro.monto) || target.montoDefault
          : target.montoDefault;

      const { monto: montoExtraido, moneda } = extraerMontoDeTextoCorreo(
        `${correo.subject}\n${correo.snippet}\n${correo.cuerpo}`,
        montoRef
      );
      const usarMontoCorreo = target.regla?.usarMontoCorreo !== false;
      const montoFinal =
        usarMontoCorreo && montoExtraido > 0
          ? montoExtraido
          : montoRef > 0
            ? montoRef
            : montoExtraido || 0;

      // Verifica posible duplicado contra movimientos recientes (ej. cargo ya registrado desde banco)
      const posibleDuplicadoMov = (movimientos || []).find((m) => {
        if (m.type === "Ingreso" || m.type === "Desembolso") return false;
        const diffDias = diferenciaDiasYMD(m.date, correo.date);
        if (diffDias > 4) return false;
        const mismoContrato =
          target.tipoOrigen === "contrato" && m.contratoId && m.contratoId === target.origenId;
        const mismaCategoria =
          target.tipoOrigen === "categoria" &&
          String(m.category || "").trim().toLowerCase() === String(target.nombre || "").trim().toLowerCase();
        const mismoMonto =
          montoFinal > 0 && Math.abs((Number(m.amount) || 0) - montoFinal) <= Math.max(5, montoFinal * 0.02);
        const mismaEntidad =
          target.entidadId && m.entidadId && target.entidadId === m.entidadId;
        return (
          mismoContrato ||
          (mismoMonto && (mismaCategoria || mismaEntidad || (target.tarjetaId && m.tarjetaId === target.tarjetaId)))
        );
      });

      const adjuntoImagen = (correo.adjuntos || []).find((a) => a.esImagen) || null;
      const adjuntoPdf = (correo.adjuntos || []).find((a) => a.esPdf) || null;

      detecciones.push({
        key: `${target.tipoOrigen}:${target.origenId}:${correo.id}`,
        tipoOrigen: target.tipoOrigen,
        origenId: target.origenId,
        nombre: target.nombre,
        entidadId: target.entidadId,
        entidadName: target.entidadName,
        metodoPago: target.metodoPago,
        tarjetaId: target.tarjetaId,
        tarjetaNombre: target.tarjetaNombre,
        item: target.item,
        cuotaSeguro,
        correo,
        montoFinal,
        montoExtraido,
        moneda: moneda || "RDS",
        posibleDuplicado: Boolean(posibleDuplicadoMov),
        duplicadoInfo: posibleDuplicadoMov
          ? `${posibleDuplicadoMov.description || posibleDuplicadoMov.category} (${posibleDuplicadoMov.date})`
          : null,
        adjuntoImagen,
        adjuntoPdf,
      });
    }
  }

  detecciones.sort((a, b) => String(b.correo.date).localeCompare(String(a.correo.date)));
  return {
    reglasActivasCount: reglasActivas.length,
    detecciones,
    yaProcesadosCount,
  };
}

/**
 * Aplica una detección confirmada por el usuario: crea el movimiento, marca pagado en Checklist,
 * sincroniza el plan de cuotas / contrato, acredita millas/puntos y opcionalmente actualiza el carnet del seguro.
 */
export async function aplicarPagoDetectadoDesdeGmail({
  deteccion,
  montoAplicar,
  accessToken,
  tarjetas = [],
  diasCobro = [15, 30],
  importarCarnetImagen = false,
}) {
  const monto = Math.round((Number(montoAplicar ?? deteccion.montoFinal) || 0) * 100) / 100;
  if (monto <= 0) {
    throw new Error(`Ingresa un monto válido para "${deteccion.nombre}".`);
  }

  const fechaMov = deteccion.correo.date || fechaStrEnZona(new Date());
  const tarjetaSel = deteccion.tarjetaId
    ? (tarjetas || []).find((t) => t.id === deteccion.tarjetaId && t.estado !== "Cancelada") || null
    : null;
  const usaTarjeta = deteccion.metodoPago === "Tarjeta de crédito" && Boolean(tarjetaSel);
  const tarjetaNombre = usaTarjeta ? tarjetaSel.alias || tarjetaSel.nombre || "Tarjeta" : "";
  const infoCiclo = usaTarjeta ? calcularPeriodoPagoTarjeta(tarjetaSel, fechaMov, diasCobro) : null;
  const periodoPagoTarjetaKey = infoCiclo?.periodoPago
    ? `${infoCiclo.periodoPago.year}-${infoCiclo.periodoPago.month}-${infoCiclo.periodoPago.quincena}`
    : null;

  if (deteccion.tipoOrigen === "categoria") {
    const cat = deteccion.item;
    const periodoMov = clasificarFecha(fechaMov, diasCobro);
    const periodoKey = periodoMov
      ? `${periodoMov.year}-${periodoMov.month}-${periodoMov.quincena}`
      : null;
    const itemKey = cat.nombre;
    const descripcion = `${cat.nombre}${cat.entidadName ? ` · ${cat.entidadName}` : ""} (Gmail)`;

    const movRef = await addMovimiento({
      type: "Gasto",
      category: cat.nombre,
      amount: monto,
      description: descripcion,
      date: fechaMov,
      clasificacion: cat.clasificacion || "Fijo",
      metodoPago: usaTarjeta ? "Tarjeta de crédito" : deteccion.metodoPago || "Transferencia",
      entidadId: cat.entidadId || null,
      entidadName: cat.entidadName || "",
      tarjetaId: usaTarjeta ? tarjetaSel.id : null,
      tarjetaNombre,
      monedaTarjeta: usaTarjeta ? deteccion.moneda || "RDS" : null,
      fechaPagoTarjeta: usaTarjeta ? infoCiclo?.fechaPagoStr || null : null,
      gmailMessageId: deteccion.correo.id,
      origenGmailProveedor: true,
      ...(periodoKey ? { origenChecklist: { periodoKey, itemKey } } : {}),
    });

    if (periodoKey) {
      await setChecklistItem(periodoKey, itemKey, {
        pagado: true,
        metodoPago: usaTarjeta ? "Tarjeta de crédito" : deteccion.metodoPago || "Transferencia",
        montoPagado: monto,
        nombre: cat.nombre,
        tarjetaId: usaTarjeta ? tarjetaSel.id : null,
        tarjetaNombre,
        tarjetaUltimos4: usaTarjeta ? tarjetaSel.ultimos4 || "" : "",
        fechaPagoTarjeta: usaTarjeta ? infoCiclo?.fechaPagoStr || null : null,
        periodoPagoTarjeta: usaTarjeta ? periodoPagoTarjetaKey : null,
        gmailMessageId: deteccion.correo.id,
      });
    }

    const prevIds = Array.isArray(cat.autoPagoCorreo?.mensajesProcesados)
      ? cat.autoPagoCorreo.mensajesProcesados
      : [];
    const mensajesProcesados = [
      deteccion.correo.id,
      ...prevIds.filter((x) => x !== deteccion.correo.id),
    ].slice(0, 60);

    await updateCategoriaGasto(cat.id, {
      autoPagoCorreo: {
        ...(cat.autoPagoCorreo || {}),
        mensajesProcesados,
        ultimoPagoDetectado: {
          messageId: deteccion.correo.id,
          fecha: fechaMov,
          monto,
          asunto: deteccion.correo.subject,
        },
      },
    });

    return {
      movimientoId: movRef?.id || null,
      lealtadGanada: movRef?.lealtadGanada || [],
      carnetActualizado: false,
    };
  }

  if (deteccion.tipoOrigen === "contrato") {
    const c = deteccion.item;
    const periodoMov = clasificarFecha(fechaMov, diasCobro);
    const periodoKey = periodoMov
      ? `${periodoMov.year}-${periodoMov.month}-${periodoMov.quincena}`
      : null;
    const itemKey = `contrato-${c.id}`;
    const descripcion = `${c.nombre}${c.entidadName ? ` · ${c.entidadName}` : ""} (Gmail)`;

    const movRef = await addMovimiento({
      type: "Gasto",
      category: "Pago de servicio",
      amount: monto,
      description: descripcion,
      date: fechaMov,
      clasificacion: "Fijo",
      metodoPago: usaTarjeta ? "Tarjeta de crédito" : deteccion.metodoPago || "Transferencia",
      entidadId: c.entidadId || null,
      entidadName: c.entidadName || "",
      contratoId: c.id,
      contratoNombre: c.nombre || "",
      tarjetaId: usaTarjeta ? tarjetaSel.id : null,
      tarjetaNombre,
      monedaTarjeta: usaTarjeta ? deteccion.moneda || "RDS" : null,
      fechaPagoTarjeta: usaTarjeta ? infoCiclo?.fechaPagoStr || null : null,
      gmailMessageId: deteccion.correo.id,
      origenGmailProveedor: true,
      ...(periodoKey ? { origenChecklist: { periodoKey, itemKey } } : {}),
    });

    if (periodoKey) {
      await setChecklistItem(periodoKey, itemKey, {
        pagado: true,
        metodoPago: usaTarjeta ? "Tarjeta de crédito" : deteccion.metodoPago || "Transferencia",
        montoPagado: monto,
        nombre: `Contrato ${c.nombre}${c.entidadName ? " · " + c.entidadName : ""}`,
        tarjetaId: usaTarjeta ? tarjetaSel.id : null,
        tarjetaNombre,
        tarjetaUltimos4: usaTarjeta ? tarjetaSel.ultimos4 || "" : "",
        fechaPagoTarjeta: usaTarjeta ? infoCiclo?.fechaPagoStr || null : null,
        periodoPagoTarjeta: usaTarjeta ? periodoPagoTarjetaKey : null,
        gmailMessageId: deteccion.correo.id,
      });
    }

    const prevIds = Array.isArray(c.autoPagoCorreo?.mensajesProcesados)
      ? c.autoPagoCorreo.mensajesProcesados
      : [];
    const mensajesProcesados = [
      deteccion.correo.id,
      ...prevIds.filter((x) => x !== deteccion.correo.id),
    ].slice(0, 60);

    await updateContrato(c.id, {
      autoPagoCorreo: {
        ...(c.autoPagoCorreo || {}),
        mensajesProcesados,
        ultimoPagoDetectado: {
          messageId: deteccion.correo.id,
          fecha: fechaMov,
          monto,
          asunto: deteccion.correo.subject,
        },
      },
    });

    return {
      movimientoId: movRef?.id || null,
      lealtadGanada: movRef?.lealtadGanada || [],
      carnetActualizado: false,
    };
  }

  // Caso Seguro (cuota programada o renovación/prima)
  const s = deteccion.item;
  const plan = s.planCuotas?.activo ? s.planCuotas : null;
  const cuota = deteccion.cuotaSeguro || null;
  const totalCuotas = plan?.cuotas?.length || plan?.cantidad || 1;
  const periodoCuotaRaw = cuota
    ? periodoDeFechaCuota(cuota.fechaVencimiento, diasCobro)
    : clasificarFecha(fechaMov, diasCobro);
  const periodoCuota = periodoCuotaRaw
    ? {
        ...periodoCuotaRaw,
        periodoKey: `${periodoCuotaRaw.year}-${periodoCuotaRaw.month}-${periodoCuotaRaw.quincena}`,
      }
    : null;
  const itemKey = cuota ? checklistKeyCuotaSeguro(s.id, cuota.numero) : null;
  const descripcion = cuota
    ? `${s.nombre} · Cuota ${cuota.numero}/${totalCuotas} (Gmail)`
    : `${s.nombre} · Pago de seguro (Gmail)`;

  const movRef = await addMovimiento({
    type: "Gasto",
    category: plan?.categoriaPresupuesto || "Seguros",
    amount: monto,
    description: descripcion,
    date: fechaMov,
    clasificacion: "Fijo",
    metodoPago: usaTarjeta ? "Tarjeta de crédito" : deteccion.metodoPago || "Transferencia",
    entidadId: s.entidadId || null,
    entidadName: s.entidadName || "",
    tarjetaId: usaTarjeta ? tarjetaSel.id : null,
    tarjetaNombre,
    monedaTarjeta: usaTarjeta ? deteccion.moneda || "RDS" : null,
    fechaPagoTarjeta: usaTarjeta ? infoCiclo?.fechaPagoStr || null : null,
    gmailMessageId: deteccion.correo.id,
    origenGmailProveedor: true,
    ...(periodoCuota && itemKey ? { origenChecklist: { periodoKey: periodoCuota.periodoKey, itemKey } } : {}),
  });

  if (periodoCuota && itemKey) {
    await setChecklistItem(periodoCuota.periodoKey, itemKey, {
      pagado: true,
      metodoPago: usaTarjeta ? "Tarjeta de crédito" : deteccion.metodoPago || "Transferencia",
      montoPagado: monto,
      nombre: `${s.nombre} · Cuota ${cuota.numero}/${totalCuotas}`,
      tarjetaId: usaTarjeta ? tarjetaSel.id : null,
      tarjetaNombre,
      tarjetaUltimos4: usaTarjeta ? tarjetaSel.ultimos4 || "" : "",
      fechaPagoTarjeta: usaTarjeta ? infoCiclo?.fechaPagoStr || null : null,
      periodoPagoTarjeta: usaTarjeta ? periodoPagoTarjetaKey : null,
      gmailMessageId: deteccion.correo.id,
    });
  }

  let planActualizado = plan;
  if (cuota) {
    planActualizado = construirPlanCuotasActualizado(s, cuota.numero, {
      pagada: true,
      fechaPago: fechaMov,
      metodoPago: usaTarjeta ? "Tarjeta de crédito" : deteccion.metodoPago || "Transferencia",
      tarjetaId: usaTarjeta ? tarjetaSel.id : null,
      tarjetaNombre,
      movimientoId: movRef?.id || null,
    });
  }

  let carnetActualizado = false;
  let carnetFotoFrenteNuevo = null;
  if (importarCarnetImagen && deteccion.adjuntoImagen && accessToken) {
    try {
      const dataUrl = await descargarAdjuntoGmailComoDataUrl(
        accessToken,
        deteccion.correo.id,
        deteccion.adjuntoImagen.attachmentId,
        deteccion.adjuntoImagen.mimeType
      );
      const resp = await fetch(dataUrl);
      const blob = await resp.blob();
      const uploadedUrl = await uploadSeguroCarnetImage(s.id, "frente", blob);
      carnetFotoFrenteNuevo = uploadedUrl || dataUrl;
      carnetActualizado = true;
      if (planActualizado) {
        planActualizado = construirPlanCuotasCarnetActualizado(
          { ...s, planCuotas: planActualizado },
          fechaMov
        );
      }
    } catch (err) {
      console.warn("No se pudo importar imagen de carnet desde Gmail:", err);
    }
  }

  const prevIds = Array.isArray(s.autoPagoCorreo?.mensajesProcesados)
    ? s.autoPagoCorreo.mensajesProcesados
    : [];
  const mensajesProcesados = [
    deteccion.correo.id,
    ...prevIds.filter((x) => x !== deteccion.correo.id),
  ].slice(0, 60);

  const patch = {
    autoPagoCorreo: {
      ...(s.autoPagoCorreo || {}),
      mensajesProcesados,
      ultimoPagoDetectado: {
        messageId: deteccion.correo.id,
        fecha: fechaMov,
        monto,
        asunto: deteccion.correo.subject,
      },
    },
  };
  if (planActualizado) patch.planCuotas = planActualizado;
  if (carnetFotoFrenteNuevo) patch.carnetFotoFrente = carnetFotoFrenteNuevo;

  await updateSeguro(s.id, patch);

  return {
    movimientoId: movRef?.id || null,
    lealtadGanada: movRef?.lealtadGanada || [],
    carnetActualizado,
  };
}
