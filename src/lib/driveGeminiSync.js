// Generador de resumen financiero estructurado para Google Drive + Gemini
// y cliente de Google Drive API v3 (scope mínimo drive.file).

import { calcularSaldosCuentas } from "./cuentasSaldo";
import { calcularPeriodoPagoTarjeta, esMovimientoConsumoTarjeta } from "./tarjetaCiclos";
import {
  generarPlanMensualCombustible,
  formatearFechaCortaRD,
} from "./combustiblePlan";
import { fechaStrEnZona } from "./quincenaConfig";
import { clearCachedDriveAccessToken } from "../firebase";

export const DRIVE_GEMINI_SYNC_DEFAULT = {
  activo: true,
  hora: "05:00", // Hora diaria en America/Santo_Domingo (editable desde Configuración)
  zonaHoraria: "America/Santo_Domingo",
  nombreDocumento: "SmartFinance - Resumen Financiero",
  fileId: "",
  fileUrl: "",
  secciones: {
    cuentas: true,
    tarjetas: true,
    combustible: true,
    serviciosYContratos: true,
    prestamos: true,
    segurosYActivos: true,
    movimientosRecientes: true,
  },
  ultimaSincronizacion: null,
  ultimoOrigen: null, // "manual" | "programado_cloud_function" | "apps_script"
  ultimoEstado: null,
  ultimoError: null,
};

export function normalizarDriveGeminiSyncConfig(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const horaValida =
    typeof src.hora === "string" && /^\d{2}:\d{2}$/.test(src.hora)
      ? src.hora
      : DRIVE_GEMINI_SYNC_DEFAULT.hora;

  return {
    ...DRIVE_GEMINI_SYNC_DEFAULT,
    ...src,
    activo: src.activo !== false,
    hora: horaValida,
    zonaHoraria: src.zonaHoraria || DRIVE_GEMINI_SYNC_DEFAULT.zonaHoraria,
    nombreDocumento:
      String(src.nombreDocumento || "").trim() ||
      DRIVE_GEMINI_SYNC_DEFAULT.nombreDocumento,
    fileId: String(src.fileId || "").trim(),
    fileUrl: String(src.fileUrl || "").trim(),
    secciones: {
      ...DRIVE_GEMINI_SYNC_DEFAULT.secciones,
      ...(src.secciones && typeof src.secciones === "object" ? src.secciones : {}),
    },
  };
}

export function extraerFileIdDeUrlDrive(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";
  // Formatos: https://docs.google.com/document/d/<ID>/edit o https://drive.google.com/file/d/<ID>/view o ?id=<ID>
  const matchD = raw.match(/\/d\/([a-zA-Z0-9_-]{15,})/);
  if (matchD) return matchD[1];
  const matchId = raw.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
  if (matchId) return matchId[1];
  // Si parece un ID puro de Drive
  if (/^[a-zA-Z0-9_-]{15,}$/.test(raw)) return raw;
  return raw;
}

function fmtRD(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return `RD$${v.toLocaleString("es-DO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fechaHoraLegibleRD(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("es-DO", {
      timeZone: "America/Santo_Domingo",
      dateStyle: "full",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

/**
 * Construye un documento de texto claro y estructurado optimizado para que
 * la app de Gemini pueda responder preguntas por voz con cifras exactas.
 */
export function construirResumenFinancieroParaGemini({
  config,
  cuentas = [],
  tarjetas = [],
  movimientos = [],
  prestamos = [],
  contratos = [],
  membresias = [],
  seguros = [],
  activos = [],
  planCombustible = null,
  diasCobro = [15, 30],
  fuentesIngreso = [],
  ahoraDate = null,
}) {
  const cfg = normalizarDriveGeminiSyncConfig(config);
  const sec = cfg.secciones;
  const ahora = ahoraDate instanceof Date ? ahoraDate : new Date();
  const hoyStr = fechaStrEnZona(ahora);
  const year = Number(hoyStr.slice(0, 4));
  const month = Number(hoyStr.slice(5, 7));
  const mesPrefix = hoyStr.slice(0, 7);

  const lineas = [];
  lineas.push(`SMARTFINANCE — RESUMEN FINANCIERO PARA CONSULTAS GEMINI`);
  lineas.push(`Actualizado: ${fechaHoraLegibleRD(ahora)} (Hora República Dominicana)`);
  lineas.push(`Sincronización programada: ${cfg.activo ? `Activa diariamente a las ${cfg.hora}` : "Pausada"}`);
  lineas.push(`Fecha de referencia: ${hoyStr}`);
  lineas.push("");

  // 1. Ingresos y resumen del mes
  const movsMes = (movimientos || []).filter((m) => String(m.date || "").startsWith(mesPrefix));
  const totalGastosMes = movsMes
    .filter((m) => m.type === "Gasto")
    .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);
  const totalIngresosMes = movsMes
    .filter((m) => m.type === "Ingreso")
    .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);

  lineas.push("=== RESUMEN DEL MES ACTUAL ===");
  lineas.push(`- Total gastos registrados este mes (${mesPrefix}): ${fmtRD(totalGastosMes)}`);
  lineas.push(`- Total ingresos registrados este mes: ${fmtRD(totalIngresosMes)}`);
  lineas.push(`- Días de cobro configurados: ${(diasCobro || [15, 30]).join(" y ")}`);
  if ((fuentesIngreso || []).length > 0) {
    const activas = fuentesIngreso.filter((f) => f.activo !== false);
    if (activas.length > 0) {
      lineas.push(
        `- Fuentes de ingreso activas: ${activas
          .map((f) => `${f.nombre || f.tipo || "Ingreso"} (${fmtRD(f.montoNeto || f.monto || 0)})`)
          .join(", ")}`
      );
    }
  }
  lineas.push("");

  // 2. Cuentas bancarias y liquidez
  if (sec.cuentas) {
    lineas.push("=== CUENTAS Y SALDOS DISPONIBLES ===");
    const saldosMap = calcularSaldosCuentas(cuentas || [], movimientos || [], prestamos || []);
    if ((cuentas || []).length === 0) {
      lineas.push("- No hay cuentas registradas.");
    } else {
      let totalLiquidez = 0;
      for (const c of cuentas) {
        const saldo = Number(saldosMap?.[c.id] ?? c.saldoInicial ?? 0);
        totalLiquidez += saldo;
        lineas.push(
          `- ${c.nombre || "Cuenta"} (${c.entidadName || c.banco || c.tipo || "Banco"}): ${fmtRD(saldo)}`
        );
      }
      lineas.push(`- Total liquidez en cuentas: ${fmtRD(totalLiquidez)}`);
    }
    lineas.push("");
  }

  // 3. Tarjetas de crédito, cortes y pagos
  if (sec.tarjetas) {
    lineas.push("=== TARJETAS DE CRÉDITO, CORTES Y PRÓXIMOS PAGOS ===");
    const tarjetasActivas = (tarjetas || []).filter((t) => t.estado !== "Cancelada");
    if (tarjetasActivas.length === 0) {
      lineas.push("- No hay tarjetas activas registradas.");
    } else {
      for (const t of tarjetasActivas) {
        const nombre = t.alias || t.nombre || "Tarjeta";
        const corte = t.fechaCorte ? `día ${t.fechaCorte}` : "sin día de corte";
        const pago = t.fechaPago ? `día ${t.fechaPago}` : "sin día de pago";
        const consumosMes = movsMes
          .filter((m) => esMovimientoConsumoTarjeta(m) && m.tarjetaId === t.id)
          .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);
        const cicloHoy = calcularPeriodoPagoTarjeta(t, hoyStr, diasCobro);
        const proxPagoTexto = cicloHoy?.fechaPagoStr
          ? `próximo pago estimado para consumos de hoy: ${formatearFechaCortaRD(cicloHoy.fechaPagoStr)}`
          : "";
        lineas.push(
          `- ${nombre} (${t.entidadName || t.banco || "Banco"}): corte ${corte}, pago ${pago}, consumos registrados este mes ${fmtRD(consumosMes)}${
            t.limite ? `, límite ${fmtRD(t.limite)}` : ""
          }${proxPagoTexto ? ` — ${proxPagoTexto}` : ""}.`
        );
      }
    }
    lineas.push("");
  }

  // 4. Plan semanal de combustible (rutina laboral)
  if (sec.combustible) {
    lineas.push("=== PLAN SEMANAL DE COMBUSTIBLE (TRABAJO) ===");
    if (!planCombustible?.activo) {
      lineas.push("- El plan semanal de combustible aún no está activado.");
    } else {
      const plan = generarPlanMensualCombustible({
        config: planCombustible,
        year,
        month,
        tarjetas,
        movimientos,
        diasCobro,
        hoyStr,
      });
      lineas.push(`- Presupuesto mensual rutina trabajo: ${fmtRD(plan.presupuestoMensual)} (${plan.cargasPorMes} cargas de ${fmtRD(plan.montoBasePorCarga)}).`);
      lineas.push(`- Gastado en trabajo este mes: ${fmtRD(plan.gastadoTrabajo)} (${plan.porcentajeUsado}%).`);
      lineas.push(`- Disponible de combustible para trabajo este mes: ${fmtRD(plan.restantePresupuesto)}.`);
      if (plan.gastadoExtra > 0) {
        lineas.push(`- Viajes extra (fuera del presupuesto laboral): ${fmtRD(plan.gastadoExtra)}.`);
      }
      if (plan.tarjeta) {
        lineas.push(`- Tarjeta vinculada: ${plan.tarjeta.alias || plan.tarjeta.nombre}.`);
      }
      for (const grp of plan.resumenPorPagoTarjeta || []) {
        lineas.push(
          `  * Ciclo pago ${grp.label}${grp.esSiguienteCorte ? " (pasa al próximo corte)" : ""}: ${grp.cargas.length} carga(s) = ${fmtRD(grp.totalPlan)}.`
        );
      }
      for (const sem of plan.semanas || []) {
        const estadoTxt = sem.completada
          ? `Completada (${fmtRD(sem.montoReal)})`
          : sem.estado === "hoy"
            ? `Toca HOY (${fmtRD(sem.montoSugerido)})`
            : sem.estado === "atrasada"
              ? `Pendiente (${fmtRD(sem.montoSugerido)})`
              : `Programada (${fmtRD(sem.montoSugerido)})`;
        const notaFer = sem.movidaPorFeriado ? ` [Movida por feriado RD: ${sem.motivoFeriado}]` : "";
        lineas.push(
          `  * Semana ${sem.numero}: ${formatearFechaCortaRD(sem.fechaRecomendada)} — ${estadoTxt}${notaFer}.`
        );
      }
    }
    lineas.push("");
  }

  // 5. Servicios, contratos y membresías recurrentes
  if (sec.serviciosYContratos) {
    lineas.push("=== SERVICIOS, CONTRATOS Y MEMBRESÍAS ===");
    const contratosActivos = (contratos || []).filter((c) => c.estado !== "Cancelado" && c.activo !== false);
    const membActivas = (membresias || []).filter((m) => m.estado !== "Cancelada" && m.activo !== false);
    if (contratosActivos.length === 0 && membActivas.length === 0) {
      lineas.push("- Sin servicios ni membresías activas.");
    } else {
      for (const c of contratosActivos) {
        lineas.push(
          `- Servicio/Contrato: ${c.nombre || c.proveedor || "Servicio"} — ${fmtRD(c.monto || c.montoEstimado || 0)}, día de pago ${c.diaPago || "N/D"}${
            c.metodoPago ? `, método: ${c.metodoPago}` : ""
          }.`
        );
      }
      for (const m of membActivas) {
        lineas.push(
          `- Membresía: ${m.nombre || "Suscripción"} — ${fmtRD(m.monto || m.costo || 0)}, día de pago ${m.diaPago || "N/D"}${
            m.frecuencia ? ` (${m.frecuencia})` : ""
          }.`
        );
      }
    }
    lineas.push("");
  }

  // 6. Préstamos activos
  if (sec.prestamos) {
    lineas.push("=== PRÉSTAMOS ACTIVOS ===");
    const prestamosActivos = (prestamos || []).filter((p) => p.estado === "Activo" || (!p.estado && Number(p.monto || 0) > 0));
    if (prestamosActivos.length === 0) {
      lineas.push("- No hay préstamos activos.");
    } else {
      for (const p of prestamosActivos) {
        lineas.push(
          `- ${p.nombre || p.entidadName || "Préstamo"}: cuota ${fmtRD(p.cuotaMensual || p.cuota || 0)}, día de pago ${p.diaPago || "N/D"}, monto original ${fmtRD(p.monto || 0)}.`
        );
      }
    }
    lineas.push("");
  }

  // 7. Seguros y activos principales
  if (sec.segurosYActivos) {
    lineas.push("=== SEGUROS Y ACTIVOS ===");
    const segurosActivos = (seguros || []).filter((s) => s.estado !== "Cancelado" && s.activo !== false);
    if (segurosActivos.length === 0 && (activos || []).length === 0) {
      lineas.push("- Sin seguros ni activos registrados.");
    } else {
      for (const s of segurosActivos) {
        lineas.push(
          `- Seguro: ${s.nombre || s.aseguradora || "Póliza"} (${s.tipo || "General"}) — cuota ${fmtRD(s.cuota || s.prima || 0)}, vence ${s.fechaVencimiento || "N/D"}.`
        );
      }
      for (const a of activos || []) {
        lineas.push(
          `- Activo: ${a.nombre || [a.marca, a.modelo].filter(Boolean).join(" ") || "Bien"} (${a.tipo || "General"})${
            a.valorEstimado ? ` — valor estimado ${fmtRD(a.valorEstimado)}` : ""
          }.`
        );
      }
    }
    lineas.push("");
  }

  // 8. Últimos movimientos
  if (sec.movimientosRecientes) {
    lineas.push("=== ÚLTIMOS 15 MOVIMIENTOS ===");
    const recientes = [...(movimientos || [])]
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
      .slice(0, 15);
    if (recientes.length === 0) {
      lineas.push("- Sin movimientos recientes.");
    } else {
      for (const m of recientes) {
        lineas.push(
          `- ${m.date || "S/F"} | ${m.type || "Gasto"} | ${m.category || "General"} | ${fmtRD(m.amount || 0)}${
            m.metodoPago ? ` | ${m.metodoPago}` : ""
          }${m.description ? ` | ${m.description}` : ""}`
        );
      }
    }
    lineas.push("");
  }

  return lineas.join("\n");
}

function crearErrorDriveApi(errData, fallbackMsg, status) {
  const rawMessage = String(errData?.error?.message || "");
  const isApiDisabled =
    /has not been used in project|is disabled/i.test(rawMessage) ||
    (Array.isArray(errData?.error?.details) &&
      errData.error.details.some((d) => d?.reason === "SERVICE_DISABLED"));

  if (isApiDisabled) {
    const projectMatch = rawMessage.match(/project\s+(\d+)/i);
    const projectNumber = projectMatch ? projectMatch[1] : "";
    const urlMatch = rawMessage.match(/https:\/\/console\.[^\s"']+/i);
    const enableUrl =
      urlMatch?.[0] ||
      (projectNumber
        ? `https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=${projectNumber}`
        : "https://console.cloud.google.com/apis/library/drive.googleapis.com");

    const err = new Error(
      projectNumber
        ? `La API de Google Drive aún no está activada en tu proyecto de Google Cloud (${projectNumber}). Actívala en el enlace de abajo, espera 1–2 minutos y vuelve a sincronizar.`
        : "La API de Google Drive aún no está activada en tu proyecto de Google Cloud. Actívala en el enlace de abajo, espera 1–2 minutos y vuelve a sincronizar."
    );
    err.code = "DRIVE_API_DISABLED";
    err.status = status;
    err.enableUrl = enableUrl;
    err.projectNumber = projectNumber;
    return err;
  }

  const err = new Error(rawMessage || fallbackMsg);
  err.status = status;
  return err;
}

async function crearDocumentoDriveMultipart(accessToken, nombreDocumento, contenidoTexto) {
  const boundary = `-------smartfinance_${Date.now()}`;
  const metadata = {
    name: nombreDocumento || DRIVE_GEMINI_SYNC_DEFAULT.nombreDocumento,
    mimeType: "application/vnd.google-apps.document",
  };
  const multipartBody = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify(metadata),
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "",
    contenidoTexto,
    `--${boundary}--`,
  ].join("\r\n");

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (res.status === 401) {
    clearCachedDriveAccessToken();
    const err = new Error("Tu sesión de Google Drive expiró. Conéctala nuevamente para sincronizar.");
    err.status = 401;
    throw err;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw crearErrorDriveApi(
      data,
      `Error al crear documento en Google Drive (HTTP ${res.status})`,
      res.status
    );
  }

  return {
    id: data.id,
    name: data.name || metadata.name,
    webViewLink: data.webViewLink || `https://docs.google.com/document/d/${data.id}/edit`,
    creado: true,
  };
}

/**
 * Crea o sobrescribe el Google Doc de resumen financiero en Google Drive usando
 * únicamente el scope mínimo drive.file.
 */
export async function sincronizarResumenConGoogleDrive({
  accessToken,
  fileId = "",
  nombreDocumento = DRIVE_GEMINI_SYNC_DEFAULT.nombreDocumento,
  contenidoTexto = "",
}) {
  if (!accessToken) {
    throw new Error("Falta el permiso de Google Drive para sincronizar.");
  }

  const idLimpio = extraerFileIdDeUrlDrive(fileId);

  if (idLimpio) {
    const patchRes = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(idLimpio)}?uploadType=media&fields=id,name,webViewLink`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "text/plain; charset=UTF-8",
        },
        body: contenidoTexto,
      }
    );

    if (patchRes.status === 401) {
      clearCachedDriveAccessToken();
      const err = new Error("Tu sesión de Google Drive expiró. Conéctala nuevamente para sincronizar.");
      err.status = 401;
      throw err;
    }

    if (patchRes.ok) {
      const data = await patchRes.json().catch(() => ({}));
      return {
        id: data.id || idLimpio,
        name: data.name || nombreDocumento,
        webViewLink: data.webViewLink || `https://docs.google.com/document/d/${idLimpio}/edit`,
        creado: false,
      };
    }

    const errData = await patchRes.json().catch(() => ({}));
    const parsedErr = crearErrorDriveApi(
      errData,
      `Error al actualizar el documento en Drive (HTTP ${patchRes.status})`,
      patchRes.status
    );
    if (parsedErr.code === "DRIVE_API_DISABLED") {
      throw parsedErr;
    }

    // Si el archivo no existe o no es editable con drive.file (404 / 403), creamos uno nuevo gestionado por esta app
    if (patchRes.status !== 404 && patchRes.status !== 403) {
      throw parsedErr;
    }
  }

  return crearDocumentoDriveMultipart(accessToken, nombreDocumento, contenidoTexto);
}
