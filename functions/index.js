const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");

initializeApp();
const db = getFirestore();
const bucket = getStorage().bucket("finance-6e127.firebasestorage.app");

const ALLOWED_EMAIL = "iventuramena@gmail.com";
const anthropicApiKey = defineSecret("ANTHROPIC_API_KEY");
const groqApiKey = defineSecret("GROQ_API_KEY");
const emailWebhookSecret = defineSecret("EMAIL_WEBHOOK_SECRET");

const UMBRAL_DIAS = 7;

function pad2Mail(n) {
  return String(n).padStart(2, "0");
}

function todayInfo() {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Santo_Domingo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const year = Number(parts.find((p) => p.type === "year")?.value);
    const month = Number(parts.find((p) => p.type === "month")?.value);
    const day = Number(parts.find((p) => p.type === "day")?.value);
    if (year && month && day) {
      return { year, month, day, fechaStr: `${year}-${pad2Mail(month)}-${pad2Mail(day)}` };
    }
  } catch {
    // Fallback
  }
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  return { year, month, day, fechaStr: `${year}-${pad2Mail(month)}-${pad2Mail(day)}` };
}

function ymPrefix(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function diasHasta(diaPago, today) {
  const { year, month, day } = today;
  const daysInThisMonth = new Date(year, month, 0).getDate();
  const targetDay = Math.min(diaPago, daysInThisMonth);
  let diff = targetDay - day;
  if (diff < 0) {
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    const daysInNextMonth = new Date(nextYear, nextMonth, 0).getDate();
    const nextTargetDay = Math.min(diaPago, daysInNextMonth);
    const msPerDay = 24 * 60 * 60 * 1000;
    diff = Math.round(
      (new Date(nextYear, nextMonth - 1, nextTargetDay) - new Date(year, month - 1, day)) / msPerDay
    );
  }
  return diff;
}

function yaPagadoEsteMes(movimientos, category, idField, id, today) {
  const prefix = ymPrefix(today.year, today.month);
  return movimientos.some((m) => m.category === category && m[idField] === id && (m.date || "").startsWith(prefix));
}

function diasRestantesProducto(p, today) {
  if (!p.seguimiento || !p.fechaInicio || !p.consumoDiario) return null;
  const inicio = new Date(p.fechaInicio + "T00:00:00");
  const hoy = new Date(today.year, today.month - 1, today.day);
  const diasTranscurridos = Math.floor((hoy - inicio) / 86400000);
  const unidadesConsumidas = diasTranscurridos * p.consumoDiario;
  const unidadesRestantes = (p.unidadesDisponibles || 0) - unidadesConsumidas;
  return Math.floor(unidadesRestantes / p.consumoDiario);
}

async function getAll(collectionName) {
  const snap = await db.collection(collectionName).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

function construirNotificaciones({ prestamos, tarjetas, membresias, contratos, productos, movimientos, today }) {
  const list = [];

  for (const p of prestamos) {
    if (p.estado !== "Activo" || !p.fechaInicio) continue;
    const diaPago = parseInt(p.fechaInicio.split("-")[2], 10);
    if (!diaPago) continue;
    if (yaPagadoEsteMes(movimientos, "Pago de préstamo", "prestamoId", p.id, today)) continue;
    const dias = diasHasta(diaPago, today);
    if (dias <= UMBRAL_DIAS) {
      list.push({ titulo: `Cuota de préstamo ${p.numero}`, subtitulo: p.entidadName || "Sin entidad", dias });
    }
  }

  for (const t of tarjetas) {
    if (t.estado !== "Activa" || !t.fechaPago) continue;
    if (yaPagadoEsteMes(movimientos, "Pago de tarjeta", "tarjetaId", t.id, today)) continue;
    const dias = diasHasta(t.fechaPago, today);
    if (dias <= UMBRAL_DIAS) {
      list.push({ titulo: `Pago de tarjeta ${t.nombre}`, subtitulo: t.entidadName || "Sin entidad", dias });
    }
  }

  for (const m of membresias) {
    if (m.estado !== "Activa" || !m.diaPago) continue;
    if (yaPagadoEsteMes(movimientos, "Pago de membresía", "membresiaId", m.id, today)) continue;
    const dias = diasHasta(m.diaPago, today);
    if (dias <= UMBRAL_DIAS) {
      list.push({ titulo: `Renovación de ${m.nombre}`, subtitulo: m.tipo || "Membresía", dias });
    }
  }

  for (const c of contratos) {
    if (c.estado !== "Activo" || !c.diaPago) continue;
    if (yaPagadoEsteMes(movimientos, "Pago de servicio", "contratoId", c.id, today)) continue;
    const dias = diasHasta(c.diaPago, today);
    if (dias <= UMBRAL_DIAS) {
      list.push({ titulo: `Pago de ${c.nombre}`, subtitulo: c.tipo || "Contrato", dias });
    }
  }

  for (const p of productos) {
    const dias = diasRestantesProducto(p, today);
    if (dias == null) continue;
    if (dias <= (p.diasAviso ?? 5)) {
      list.push({
        titulo: dias <= 0 ? `Se acabó: ${p.name}` : `Se acaba pronto: ${p.name}`,
        subtitulo: p.entidadName || p.category || "Producto",
        dias,
      });
    }
  }

  return list.sort((a, b) => a.dias - b.dias);
}

function etiquetaDias(dias) {
  if (dias <= 0) return "Hoy";
  if (dias === 1) return "Mañana";
  return `En ${dias} días`;
}

function construirHtml(notificaciones) {
  const filas = notificaciones
    .map(
      (n) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e5ded0;">
          <div style="font-weight:600;color:#26241f;font-size:14px;">${n.titulo}</div>
          <div style="color:#6f6a5e;font-size:12px;">${n.subtitulo}</div>
        </td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5ded0;text-align:right;">
          <span style="background:${n.dias <= 1 ? "#fbefe9" : "#fbf1de"};color:${n.dias <= 1 ? "#a23e2e" : "#b8892b"};padding:3px 10px;border-radius:14px;font-size:12px;font-weight:600;">
            ${etiquetaDias(n.dias)}
          </span>
        </td>
      </tr>`
    )
    .join("");

  return `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;">
      <h2 style="color:#26241f;">Tus alertas de Smart Finance</h2>
      <p style="color:#6f6a5e;font-size:13px;">Esto es lo que tienes por vencer en los próximos ${UMBRAL_DIAS} días:</p>
      <table style="width:100%;border-collapse:collapse;background:#fffefc;border:1px solid #e5ded0;border-radius:8px;">
        ${filas}
      </table>
      <p style="color:#a39b86;font-size:11px;margin-top:16px;">
        Abre tu app para más detalles: https://inelsonv.github.io/Finance/
      </p>
    </div>`;
}

function formatMoneyMail(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Reglas de quincena configurables (espejo exacto de src/lib/quincenaConfig.js)
const DIAS_COBRO_DEFAULT_SERVER = [15, 30];

function normalizarDiasCobroServer(diasConfig) {
  const raw = Array.isArray(diasConfig) && diasConfig.length ? diasConfig : DIAS_COBRO_DEFAULT_SERVER;
  const norm = [...new Set(raw.map((d) => parseInt(d, 10)).filter((d) => Number.isFinite(d) && d >= 1 && d <= 31))].sort(
    (a, b) => a - b
  );
  return norm.length ? norm : DIAS_COBRO_DEFAULT_SERVER;
}

function cortesDelMesServer(diasCobro, year, month) {
  const max = new Date(year, month, 0).getDate();
  const norm = normalizarDiasCobroServer(diasCobro);
  return [...new Set(norm.map((d) => Math.min(d, max)))].sort((a, b) => a - b);
}

function clasificarFechaServer(fechaStr, diasCobroConfig) {
  if (!fechaStr || typeof fechaStr !== "string") return null;
  const parts = fechaStr.split("-").map(Number);
  if (parts.length < 3 || parts.some(isNaN)) return null;
  const [year, month, day] = parts;
  const cortes = cortesDelMesServer(diasCobroConfig, year, month);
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

function sumarDiasAFechaStrServer(fechaStr, dias) {
  const [y, m, d] = String(fechaStr).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + dias));
  return `${dt.getUTCFullYear()}-${pad2Mail(dt.getUTCMonth() + 1)}-${pad2Mail(dt.getUTCDate())}`;
}

function rangoFechasQuincenaServer(year, month, quincena, diasCobroConfig) {
  const diasCobro = normalizarDiasCobroServer(diasCobroConfig);
  const cortes = cortesDelMesServer(diasCobro, year, month);
  const num = parseInt(String(quincena || "Q1").replace("Q", ""), 10) || 1;
  if (num === 1) {
    const mesAnterior = month === 1 ? 12 : month - 1;
    const yearAnterior = month === 1 ? year - 1 : year;
    const cortesAnt = cortesDelMesServer(diasCobro, yearAnterior, mesAnterior);
    const inicioDia = cortesAnt[cortesAnt.length - 1];
    const finDia = cortes[0] - 1;
    return {
      fechaInicio: `${yearAnterior}-${pad2Mail(mesAnterior)}-${pad2Mail(inicioDia)}`,
      fechaFin: `${year}-${pad2Mail(month)}-${pad2Mail(finDia)}`,
    };
  }
  const inicioDia = cortes[num - 2];
  const finDia = (cortes[num - 1] ?? cortes[cortes.length - 1]) - 1;
  return {
    fechaInicio: `${year}-${pad2Mail(month)}-${pad2Mail(inicioDia)}`,
    fechaFin: `${year}-${pad2Mail(month)}-${pad2Mail(finDia)}`,
  };
}

function evaluarEnvioUnDiaAntesServer(diasCobroConfig, today) {
  const diasCobro = normalizarDiasCobroServer(diasCobroConfig);
  const hoyStr = today.fechaStr || `${today.year}-${pad2Mail(today.month)}-${pad2Mail(today.day)}`;
  const mananaStr = sumarDiasAFechaStrServer(hoyStr, 1);
  const [my, mm, md] = mananaStr.split("-").map(Number);
  const cortesManana = cortesDelMesServer(diasCobro, my, mm);
  const esDiaPrevioACobro = cortesManana.includes(md);
  const periodoObjetivo = esDiaPrevioACobro ? clasificarFechaServer(mananaStr, diasCobro) : null;
  return {
    diasCobro,
    hoyStr,
    mananaStr,
    esDiaPrevioACobro,
    fechaCobro: esDiaPrevioACobro ? mananaStr : null,
    periodoObjetivo,
  };
}

function esCuotaDivididaEnMesServer(prestamo, mes, anio) {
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
    const lista = Array.isArray(prestamo.semestresDivision) && prestamo.semestresDivision.length ? prestamo.semestresDivision : [1];
    return lista.includes(sem);
  }
  if (escenario === "trimestral") {
    const tri = Math.ceil(numMes / 3);
    const lista = Array.isArray(prestamo.trimestresDivision) && prestamo.trimestresDivision.length ? prestamo.trimestresDivision : [1];
    return lista.includes(tri);
  }
  if (escenario === "personalizado") {
    return Array.isArray(prestamo.mesesDivision) && prestamo.mesesDivision.includes(numMes);
  }
  return true;
}

function esMicrocreditoServer(p) {
  return Boolean(p && (p.tipoPrestamo === "Microcrédito" || p.frecuenciaCuota === "Fecha límite" && p.esMicrocredito));
}

function contratoActivoEnMesServer(contrato, year, month) {
  if (!contrato || contrato.estado !== "Activo") return false;
  const ym = `${year}-${pad2Mail(month)}`;
  if (contrato.fechaInicio && String(contrato.fechaInicio).slice(0, 7) > ym) return false;
  if (contrato.fechaFin && String(contrato.fechaFin).slice(0, 7) < ym) return false;
  return true;
}

function calcularQuincenaEfectivaContratoServer(diaPago, diasGracia, year, month) {
  const maxDia = new Date(year, month, 0).getDate();
  const dia = Math.min(Math.max(Number(diaPago) || 1, 1), maxDia);
  const dt = new Date(Date.UTC(year, month - 1, dia + (Number(diasGracia) || 0)));
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  const d = dt.getUTCDate();
  return { year: y, month: m, quincena: d >= 15 ? "Q2" : "Q1" };
}

function celdaPrestamoQuincena(prestamo, year, month) {
  if (!prestamo.fechaInicio || !prestamo.cuota || !prestamo.plazo) return null;
  const [sy, sm, sd] = prestamo.fechaInicio.split("-").map(Number);
  if (!sy || !sm) return null;
  const mesesTotales = prestamo.plazoUnidad === "años" ? (prestamo.plazo || 0) * 12 : prestamo.plazo || 0;
  if (!mesesTotales) return null;
  const offset = (year - sy) * 12 + (month - sm);
  const activo = offset >= 0 && offset < mesesTotales;
  if (!activo) return null;
  return sd && sd >= 15 ? "Q2" : "Q1";
}

function escapeHtmlMail(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function construirItemsPresupuestoQuincenaServer(periodo, diasCobro) {
  const periodoKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
  const [categoriasGasto, presupuestoSnap, prestamos, tarjetas, contratos, eventos, movimientos, checklistSnap, tcSnap] =
    await Promise.all([
      getAll("categoriasGasto"),
      db.collection("presupuestos").doc(String(periodo.year)).get(),
      getAll("prestamos"),
      getAll("tarjetas"),
      getAll("contratos"),
      getAll("calendario"),
      getAll("movimientos"),
      db.collection("checklistPagos").doc(periodoKey).get(),
      db.collection("config").doc("tipoCambio").get(),
    ]);

  const presupuesto = presupuestoSnap.exists ? presupuestoSnap.data() : {};
  const checklist = checklistSnap.exists ? checklistSnap.data() : {};
  const tipoCambio = tcSnap.exists ? Number(tcSnap.data()?.rates?.DOP || tcSnap.data()?.usd || 60.3) : 60.3;
  const rango = rangoFechasQuincenaServer(periodo.year, periodo.month, periodo.quincena, diasCobro);
  const { fechaInicio, fechaFin } = rango;

  const estaEliminado = (keys = []) => keys.some((k) => k && checklist?.items?.[k]?.eliminado === true);
  const categoriasMap = new Map();
  for (const c of categoriasGasto) {
    if (c?.nombre) categoriasMap.set(c.nombre.trim().toLowerCase(), c);
  }

  const items = [];
  const nombresCats = new Set();
  for (const c of categoriasGasto) if (c?.nombre) nombresCats.add(c.nombre.trim());
  for (const pk of Object.keys(presupuesto || {})) {
    if (pk && !pk.startsWith("_")) nombresCats.add(pk.trim());
  }

  const agregadas = new Set();
  for (const nombreCat of nombresCats) {
    const lower = nombreCat.toLowerCase();
    if (agregadas.has(lower)) continue;
    let catData = presupuesto?.[nombreCat];
    let catKeyPresup = nombreCat;
    if (!catData) {
      for (const [pk, pv] of Object.entries(presupuesto || {})) {
        if (pk.trim().toLowerCase() === lower) {
          catData = pv;
          catKeyPresup = pk;
          break;
        }
      }
    }
    const mesStr = String(periodo.month);
    const valMes = catData?.[mesStr] ?? catData?.[periodo.month] ?? catData?.[mesStr.padStart(2, "0")];
    const rawVal = valMes?.[periodo.quincena];
    const base = typeof rawVal === "number" ? rawVal : parseFloat(String(rawVal ?? "").replace(/,/g, "").trim());
    if (!Number.isFinite(base) || base <= 0) continue;

    agregadas.add(lower);
    const c = categoriasMap.get(lower) || { nombre: nombreCat, clasificacion: "Fijo" };
    const itemKey = c.nombre || nombreCat;
    if (estaEliminado([itemKey, nombreCat, c.nombre, catKeyPresup])) continue;

    const saved = checklist?.items?.[itemKey] || checklist?.items?.[catKeyPresup] || {};
    const montoFinal = saved?.montoOverride != null ? Number(saved.montoOverride) : base;
    if (!Number.isFinite(montoFinal) || montoFinal <= 0) continue;

    items.push({
      key: itemKey,
      nombre: c.nombre || nombreCat,
      monto: Math.round(montoFinal * 100) / 100,
      metodoDefault: saved?.metodoPago || c.metodoPagoDefault || "Sin definir",
      clasificacion: c.clasificacion || "Fijo",
      pagado: Boolean(saved?.pagado),
    });
  }

  for (const p of prestamos) {
    if (!p || esMicrocreditoServer(p) || p.estado !== "Activo") continue;
    const baseKey = `prestamo-${p.id}`;
    if (estaEliminado([baseKey])) continue;

    const ovKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
    let montoPresup = 0;

    if (p.presupuestoOverrides && Object.prototype.hasOwnProperty.call(p.presupuestoOverrides, ovKey)) {
      const ovVal = Number(p.presupuestoOverrides[ovKey]);
      if (Number.isFinite(ovVal)) montoPresup = Math.max(ovVal, 0);
    } else if (p.frecuenciaCuota === "Personalizado") {
      for (const c of p.cuotasPersonalizadas || []) {
        if (!c?.fecha || c.fecha < fechaInicio || c.fecha > fechaFin) continue;
        montoPresup += Number(c.monto) > 0 ? Number(c.monto) : Number(p.cuota) || 0;
      }
    } else if (p.frecuenciaCuota === "Fecha límite" && p.fechaLimite) {
      if (p.fechaLimite >= fechaInicio && p.fechaLimite <= fechaFin) {
        montoPresup = Number(p.cuota) || Number(p.montoAprobado) || 0;
      }
    } else if (p.fechaInicio && p.cuota) {
      const [sy, sm, sd] = p.fechaInicio.split("-").map(Number);
      if (sy && sm) {
        const mesesTotales = p.plazoUnidad === "años" ? (p.plazo || 0) * 12 : p.plazo || 0;
        const offset = (periodo.year - sy) * 12 + (periodo.month - sm);
        const activo = offset >= 0 && offset < mesesTotales;
        const qCuota = sd && sd >= 15 ? "Q2" : "Q1";
        const overrides = p.quincenaOverrides || {};
        const overrideMes = overrides[`${periodo.month}-${periodo.year}`];
        const tieneMove = overrideMes && typeof overrideMes === "object";

        if (esCuotaDivididaEnMesServer(p, periodo.month, periodo.year)) {
          const q1M = p.cuotaQ1 != null ? Number(p.cuotaQ1) : Math.round((Number(p.cuota) || 0) / 2);
          const q2M = p.cuotaQ2 != null ? Number(p.cuotaQ2) : (Number(p.cuota) || 0) - q1M;
          const mQ = periodo.quincena === "Q1" ? q1M : q2M;
          if (activo && !tieneMove) montoPresup += mQ;
          for (const dest of Object.values(overrides)) {
            if (dest && dest.year === periodo.year && dest.month === periodo.month && dest.quincena === periodo.quincena) {
              montoPresup += mQ;
            }
          }
        } else {
          if (activo && !tieneMove && qCuota === periodo.quincena) montoPresup += Number(p.cuota) || 0;
          for (const dest of Object.values(overrides)) {
            if (dest && dest.year === periodo.year && dest.month === periodo.month && dest.quincena === periodo.quincena) {
              montoPresup += Number(p.cuota) || 0;
            }
          }
        }
      }
    }

    const saved = checklist?.items?.[baseKey] || {};
    const montoFinal = saved?.montoOverride != null ? Number(saved.montoOverride) : montoPresup;
    if (!Number.isFinite(montoFinal) || montoFinal <= 0) continue;

    items.push({
      key: baseKey,
      nombre: `Préstamo ${p.numero || p.nombre || ""}${p.entidadName ? " · " + p.entidadName : ""}`.trim(),
      monto: Math.round(montoFinal * 100) / 100,
      metodoDefault: saved?.metodoPago || p.metodoPago || "Transferencia",
      clasificacion: "Fijo",
      esPrestamo: true,
      pagado: Boolean(saved?.pagado),
    });
  }

  for (const c of contratos) {
    if (!c || c.estado !== "Activo") continue;
    const contractKey = `contrato-${c.id}`;
    if (estaEliminado([contractKey, `Contrato ${c.nombre}`])) continue;
    const ovKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
    let monto = 0;
    if (c.presupuestoOverrides && Object.prototype.hasOwnProperty.call(c.presupuestoOverrides, ovKey)) {
      monto = Math.max(Number(c.presupuestoOverrides[ovKey]) || 0, 0);
    } else if (c.diaPago && c.montoEstimado) {
      for (const offset of [0, -1]) {
        let mFac = periodo.month + offset;
        let yFac = periodo.year;
        if (mFac < 1) { mFac = 12; yFac -= 1; }
        if (!contratoActivoEnMesServer(c, yFac, mFac)) continue;
        const ef = calcularQuincenaEfectivaContratoServer(c.diaPago, c.diasGracia, yFac, mFac);
        if (ef && ef.year === periodo.year && ef.month === periodo.month && ef.quincena === periodo.quincena) {
          monto = Number(c.montoEstimado) || 0;
          break;
        }
      }
    }
    const saved = checklist?.items?.[contractKey] || {};
    const montoFinal = saved?.montoOverride != null ? Number(saved.montoOverride) : monto;
    if (!Number.isFinite(montoFinal) || montoFinal <= 0) continue;
    items.push({
      key: contractKey,
      nombre: `Contrato ${c.nombre}${c.entidadName ? " · " + c.entidadName : ""}`,
      monto: Math.round(montoFinal * 100) / 100,
      metodoDefault: saved?.metodoPago || c.metodoPago || "Sin definir",
      clasificacion: "Fijo",
      esContrato: true,
      pagado: Boolean(saved?.pagado),
    });
  }

  const aplicaTarjetas = periodo.year > 2026 || (periodo.year === 2026 && periodo.month >= 11);
  for (const t of tarjetas) {
    if (!t || (t.estado && t.estado !== "Activa")) continue;
    const diaPago = Number(t.fechaPago) || 20;
    const q = diaPago >= 15 ? "Q2" : "Q1";
    const ovKeyRD = `${periodo.year}-${periodo.month}-${periodo.quincena}-RD`;
    const ovKeyLeg = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
    const hasOvRD = t.presupuestoOverrides && (Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyRD) || Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyLeg));
    const valOvRD = hasOvRD ? Number(Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyRD) ? t.presupuestoOverrides[ovKeyRD] : t.presupuestoOverrides[ovKeyLeg]) : null;
    if (hasOvRD && Number.isFinite(valOvRD) && valOvRD > 0) {
      items.push({
        key: `tarjeta-${t.id}-rd`,
        nombre: `Tarjeta ${t.alias || t.nombre} — abono presupuestado`,
        monto: Math.round(valOvRD * 100) / 100,
        metodoDefault: t.metodoPago || "Transferencia",
        clasificacion: "Fijo",
        esTarjeta: true,
        pagado: false,
      });
    } else if (aplicaTarjetas && q === periodo.quincena && Number(t.saldoActual) > 0 && Number(t.pagoMinimo) > 0) {
      items.push({
        key: `tarjeta-${t.id}-rd`,
        nombre: `Tarjeta ${t.alias || t.nombre} — pago mínimo`,
        monto: Math.round(Number(t.pagoMinimo) * 100) / 100,
        metodoDefault: t.metodoPago || "Transferencia",
        clasificacion: "Fijo",
        esTarjeta: true,
        pagado: false,
      });
    }
    const ovKeyUSD = `${periodo.year}-${periodo.month}-${periodo.quincena}-USD`;
    const hasOvUSD = t.presupuestoOverrides && Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyUSD);
    const valOvUSD = hasOvUSD ? Number(t.presupuestoOverrides[ovKeyUSD]) : null;
    if (hasOvUSD && Number.isFinite(valOvUSD) && valOvUSD > 0) {
      items.push({
        key: `tarjeta-${t.id}-usd`,
        nombre: `Tarjeta ${t.alias || t.nombre} — abono presupuestado (USD)`,
        monto: Math.round(valOvUSD * 100) / 100,
        metodoDefault: t.metodoPago || "Transferencia",
        clasificacion: "Fijo",
        esTarjeta: true,
        pagado: false,
      });
    } else if (aplicaTarjetas && t.tieneMonedaSecundaria && q === periodo.quincena && Number(t.saldoActualUSD) > 0 && Number(t.pagoMinimoUSD) > 0) {
      items.push({
        key: `tarjeta-${t.id}-usd`,
        nombre: `Tarjeta ${t.alias || t.nombre} — pago mínimo (USD)`,
        monto: Math.round(Number(t.pagoMinimoUSD) * tipoCambio * 100) / 100,
        metodoDefault: t.metodoPago || "Transferencia",
        clasificacion: "Fijo",
        esTarjeta: true,
        pagado: false,
      });
    }
  }

  for (const e of eventos) {
    if (!e || e.estado === "Cancelado" || !e.fecha) continue;
    const info = clasificarFechaServer(e.fecha, diasCobro);
    if (!info || info.year !== periodo.year || info.month !== periodo.month || info.quincena !== periodo.quincena) continue;
    const montoEv = Number(e.montoEstimado) || 0;
    if (montoEv <= 0) continue;
    const evKey = `evento-${e.id}`;
    if (estaEliminado([evKey])) continue;
    items.push({
      key: evKey,
      nombre: e.titulo || e.tipo || "Evento agendado",
      monto: Math.round(montoEv * 100) / 100,
      metodoDefault: "Sin definir",
      clasificacion: "Variable",
      esEvento: true,
      fechaCuota: e.fecha,
      pagado: e.estado === "Completado",
    });
  }

  items.sort((a, b) => b.monto - a.monto);
  let total = 0;
  let pagado = 0;
  const metodoMap = {};
  for (const it of items) {
    total += it.monto;
    if (it.pagado) pagado += it.monto;
    else {
      const m = it.metodoDefault || "Sin definir";
      metodoMap[m] = (metodoMap[m] || 0) + it.monto;
    }
  }

  return {
    items,
    rango,
    totales: {
      total: Math.round(total * 100) / 100,
      pagado: Math.round(pagado * 100) / 100,
      pendiente: Math.round((total - pagado) * 100) / 100,
    },
    resumenPorMetodo: Object.entries(metodoMap).sort((a, b) => b[1] - a[1]),
  };
}

function construirHtmlPresupuestoQuincena({ periodo, fechaCobro, diasCobro, rango, items, totales, resumenPorMetodo, destinatario }) {
  const MESES = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
  ];
  const nombreMes = MESES[(periodo.month || 1) - 1] || "";
  const numQ = parseInt(String(periodo.quincena || "Q1").replace("Q", ""), 10) || 1;
  const ordQ = numQ === 1 ? "1ª quincena" : numQ === 2 ? "2ª quincena" : `${numQ}ª quincena`;
  const link = `https://inelsonv.github.io/Finance/?tab=checklist-pagos&year=${periodo.year}&month=${periodo.month}&quincena=${periodo.quincena}`;

  const filas = items
    .map(
      (it) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:600;">
          ${escapeHtmlMail(it.nombre)}
          <div style="font-size:11px;color:#64748b;font-weight:400;">${escapeHtmlMail(it.metodoDefault || "Sin definir")}</div>
        </td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;color:#0f172a;font-size:13px;">${formatMoneyMail(it.monto)}</td>
      </tr>`
    )
    .join("");

  const filasMetodos = resumenPorMetodo
    .map(
      ([metodo, monto]) => `
      <tr>
        <td style="padding:6px 10px;border-bottom:1px solid #f1f5f9;font-size:12px;color:#334155;">${escapeHtmlMail(metodo)}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #f1f5f9;text-align:right;font-size:12px;font-weight:700;color:#0f172a;">${formatMoneyMail(monto)}</td>
      </tr>`
    )
    .join("");

  return `
    <div style="font-family:Arial,sans-serif;max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="background:linear-gradient(135deg,#0f172a,#1e1b4b);color:#ffffff;padding:24px;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#60a5fa;font-weight:700;margin-bottom:6px;">
          📊 SMART FINANCE · RECORDATORIO PREVIO AL COBRO
        </div>
        <h2 style="margin:0 0 6px 0;font-size:20px;color:#ffffff;">Presupuesto ${ordQ} de ${nombreMes} ${periodo.year}</h2>
        <p style="margin:0;font-size:12.5px;color:#cbd5e1;">
          Mañana <strong>${escapeHtmlMail(fechaCobro)}</strong> es tu día de cobro (días configurados: ${escapeHtmlMail(diasCobro.join(", "))}).
          Período: ${escapeHtmlMail(rango?.fechaInicio || "")} al ${escapeHtmlMail(rango?.fechaFin || "")}.
        </p>
      </div>
      <div style="padding:20px;background:#f8fafc;">
        <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:14px;margin-bottom:16px;">
          <div style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Total presupuestado</div>
          <div style="font-size:22px;font-weight:800;color:#0f172a;margin-top:4px;">${formatMoneyMail(totales.total)}</div>
          <div style="font-size:12px;color:#64748b;margin-top:2px;">${items.length} partidas programadas · Por disponer: <strong>${formatMoneyMail(totales.pendiente)}</strong></div>
        </div>
        ${
          resumenPorMetodo.length > 0
            ? `<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:16px;">
                 <div style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:8px;">💳 Disposición por método</div>
                 <table style="width:100%;border-collapse:collapse;">${filasMetodos}</table>
               </div>`
            : ""
        }
        ${
          items.length === 0
            ? `<p style="color:#64748b;font-size:13px;">Todavía no tienes partidas presupuestadas para esa quincena.</p>`
            : `<table style="width:100%;border-collapse:collapse;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
                ${filas}
                <tr style="background:#f1f5f9;">
                  <td style="padding:12px;font-weight:800;color:#0f172a;font-size:13px;">TOTAL PRESUPUESTADO</td>
                  <td style="padding:12px;text-align:right;font-weight:800;color:#0f172a;font-size:14px;">${formatMoneyMail(totales.total)}</td>
                </tr>
              </table>`
        }
        <p style="margin-top:20px;text-align:center;">
          <a href="${link}" style="background:#2563eb;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-size:13px;font-weight:700;display:inline-block;">
            Abrir checklist y presupuesto de esta quincena
          </a>
        </p>
        <p style="margin-top:16px;font-size:11px;color:#64748b;text-align:center;">
          Enviado automáticamente 1 día antes de tu cobro a ${escapeHtmlMail(destinatario)}.
        </p>
      </div>
    </div>`;
}

// Mes anterior al indicado en "today" (para el resumen que se envía el día 1
// de cada mes, resumiendo el mes que acaba de terminar).
function mesAnterior(today) {
  let month = today.month - 1;
  let year = today.year;
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  return { year, month };
}

function rangoFechasMes(year, month) {
  const pad = (n) => String(n).padStart(2, "0");
  const diasEnMes = new Date(year, month, 0).getDate();
  return { desde: `${year}-${pad(month)}-01`, hasta: `${year}-${pad(month)}-${pad(diasEnMes)}` };
}

async function construirResumenMensual(year, month) {
  const [categoriasGasto, presupuestoSnap, prestamos, movimientos, puntosHistorial] = await Promise.all([
    getAll("categoriasGasto"),
    db.collection("presupuestos").doc(String(year)).get(),
    getAll("prestamos"),
    getAll("movimientos"),
    getAll("puntosHistorial"),
  ]);
  const presupuesto = presupuestoSnap.exists ? presupuestoSnap.data() : {};
  const { desde, hasta } = rangoFechasMes(year, month);

  let presupuestado = 0;
  for (const c of categoriasGasto) {
    for (const q of ["Q1", "Q2"]) {
      const val = presupuesto?.[c.nombre]?.[String(month)]?.[q];
      if (typeof val === "number") presupuestado += val;
    }
  }
  for (const p of prestamos) {
    if (p.estado !== "Activo") continue;
    if (p.frecuenciaCuota === "Personalizado") {
      for (const cuota of p.cuotasPersonalizadas || []) {
        if (!cuota.fecha || !cuota.monto) continue;
        if (cuota.fecha >= desde && cuota.fecha <= hasta) presupuestado += Number(cuota.monto) || 0;
      }
      continue;
    }
    const q = celdaPrestamoQuincena(p, year, month);
    if (q) presupuestado += Number(p.cuota) || 0;
  }

  let gastado = 0;
  for (const m of movimientos) {
    if (m.type !== "Gasto") continue;
    if (!m.date || m.date < desde || m.date > hasta) continue;
    gastado += Number(m.amount) || 0;
  }

  let puntosGanadosMes = 0;
  for (const ph of puntosHistorial) {
    if (!ph.fecha || ph.fecha < desde || ph.fecha > hasta) continue;
    if (ph.puntos > 0) puntosGanadosMes += ph.puntos;
  }

  const puntosSnap = await db.collection("config").doc("puntos").get();
  const puntosTotal = puntosSnap.exists ? puntosSnap.data().total || 0 : 0;

  return { presupuestado, gastado, puntosGanadosMes, puntosTotal };
}

function construirHtmlResumenMensual(year, month, resumen) {
  const nombreMes = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
  ][month - 1];
  const { presupuestado, gastado, puntosGanadosMes, puntosTotal } = resumen;
  const exitoso = presupuestado > 0 && gastado <= presupuestado;
  const diferencia = presupuestado - gastado;
  const link = `https://inelsonv.github.io/Finance/?tab=presupuesto-mensual`;

  const mensajeEstado =
    presupuestado <= 0
      ? { titulo: "Sin presupuesto configurado", color: "#6f6a5e", detalle: "No tenías montos presupuestados este mes, así que no se puede evaluar." }
      : exitoso
      ? { titulo: "✅ ¡Mes exitoso!", color: "#5b7a5b", detalle: `Te mantuviste dentro de tu presupuesto, con ${formatMoneyMail(diferencia)} de margen.` }
      : { titulo: "⚠️ Te excediste este mes", color: "#a23e2e", detalle: `Gastaste ${formatMoneyMail(Math.abs(diferencia))} más de lo presupuestado.` };

  return `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;">
      <h2 style="color:#26241f;">📊 Resumen de ${nombreMes} ${year}</h2>

      <div style="background:${mensajeEstado.color}1a;border:1px solid ${mensajeEstado.color};border-radius:10px;padding:14px;margin-bottom:16px;">
        <div style="font-weight:700;color:${mensajeEstado.color};font-size:15px;margin-bottom:4px;">${mensajeEstado.titulo}</div>
        <div style="color:#6f6a5e;font-size:13px;">${mensajeEstado.detalle}</div>
      </div>

      <table style="width:100%;border-collapse:collapse;background:#fffefc;border:1px solid #e5ded0;border-radius:8px;margin-bottom:16px;">
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e5ded0;color:#6f6a5e;font-size:13px;">Presupuestado</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5ded0;text-align:right;font-weight:600;color:#26241f;font-size:14px;">${formatMoneyMail(presupuestado)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e5ded0;color:#6f6a5e;font-size:13px;">Gastado</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5ded0;text-align:right;font-weight:600;color:#26241f;font-size:14px;">${formatMoneyMail(gastado)}</td>
        </tr>
        <tr>
          <td style="padding:10px 12px;color:#6f6a5e;font-size:13px;">🏆 Puntos ganados este mes</td>
          <td style="padding:10px 12px;text-align:right;font-weight:600;color:#b8892b;font-size:14px;">+${Math.round(puntosGanadosMes)}</td>
        </tr>
      </table>

      <p style="color:#6f6a5e;font-size:13px;">
        Tienes <strong style="color:#b8892b;">$${Math.round(puntosTotal)}</strong> puntos disponibles en total para canjear.
      </p>

      <p style="margin-top:16px;">
        <a href="${link}" style="background:#5b7a5b;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-size:13px;font-weight:600;">
          Ver Presupuesto mensual
        </a>
      </p>
    </div>`;
}

exports.avisoDiarioAlertas = onSchedule(
  { schedule: "every day 08:00", timeZone: "America/Santo_Domingo" },
  async () => {
    const today = todayInfo();

    const [configSnap, reportesSnap, diasCobroSnap] = await Promise.all([
      db.collection("config").doc("notificaciones").get(),
      db.collection("config").doc("reportesQuincenaEmail").get(),
      db.collection("config").doc("diasCobro").get(),
    ]);

    const emailNotif = configSnap.exists ? configSnap.data().email : ALLOWED_EMAIL;
    const reportesCfg = reportesSnap.exists ? reportesSnap.data() : { email: ALLOWED_EMAIL, activoDiasCobro: true };
    const emailQuincena = (reportesCfg.email || emailNotif || ALLOWED_EMAIL).trim();
    const diasCobro = normalizarDiasCobroServer(diasCobroSnap.exists ? diasCobroSnap.data()?.dias : null);

    // 1. El día 1 de cada mes, envía el resumen financiero del mes que acaba de terminar.
    if (emailNotif && today.day === 1) {
      const { year: yearAnterior, month: monthAnterior } = mesAnterior(today);
      const resumen = await construirResumenMensual(yearAnterior, monthAnterior);
      const nombreMesAnterior = [
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
      ][monthAnterior - 1];

      await db.collection("mail").add({
        to: [emailNotif],
        message: {
          subject: `Smart Finance: resumen de ${nombreMesAnterior}`,
          html: construirHtmlResumenMensual(yearAnterior, monthAnterior, resumen),
        },
      });
      console.log(`Correo de resumen mensual encolado para ${emailNotif} (${nombreMesAnterior} ${yearAnterior}).`);
    }

    // 2. Alertas diarias de vencimientos y productos
    if (emailNotif) {
      const [prestamos, tarjetas, membresias, contratos, productos, movimientos] = await Promise.all([
        getAll("prestamos"),
        getAll("tarjetas"),
        getAll("membresias"),
        getAll("contratos"),
        getAll("productos"),
        getAll("movimientos"),
      ]);

      const notificaciones = construirNotificaciones({ prestamos, tarjetas, membresias, contratos, productos, movimientos, today });

      if (notificaciones.length > 0) {
        await db.collection("mail").add({
          to: [emailNotif],
          message: {
            subject: `Smart Finance: ${notificaciones.length} alerta${notificaciones.length !== 1 ? "s" : ""} pendiente${notificaciones.length !== 1 ? "s" : ""}`,
            html: construirHtml(notificaciones),
          },
        });
        console.log(`Correo de alertas encolado para ${emailNotif} con ${notificaciones.length} notificaciones.`);
      } else {
        console.log("No hay alertas pendientes hoy.");
      }
    }

    // 3. Envío automático 1 DÍA ANTES de cada día de cobro configurado (config/diasCobro)
    if (reportesCfg.activoDiasCobro !== false && emailQuincena) {
      const envioPrevio = evaluarEnvioUnDiaAntesServer(diasCobro, today);
      if (envioPrevio.esDiaPrevioACobro && envioPrevio.periodoObjetivo) {
        const periodo = envioPrevio.periodoObjetivo;
        const periodoKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
        const envioKey = `${envioPrevio.fechaCobro}_${periodoKey}`;
        const safeDocId = `quincena_${envioKey.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

        const yaRegistrado = Boolean(reportesCfg?.ultimoEnvioPorFecha?.[envioKey]);
        const mailSnap = yaRegistrado ? null : await db.collection("mail").doc(safeDocId).get();

        if (!yaRegistrado && (!mailSnap || !mailSnap.exists)) {
          const detalle = await construirItemsPresupuestoQuincenaServer(periodo, envioPrevio.diasCobro);
          const html = construirHtmlPresupuestoQuincena({
            periodo,
            fechaCobro: envioPrevio.fechaCobro,
            diasCobro: envioPrevio.diasCobro,
            rango: detalle.rango,
            items: detalle.items,
            totales: detalle.totales,
            resumenPorMetodo: detalle.resumenPorMetodo,
            destinatario: emailQuincena,
          });
          const MESES_CAP = [
            "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
            "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
          ];
          const numQ = parseInt(String(periodo.quincena || "Q1").replace("Q", ""), 10) || 1;
          const ordQ = numQ === 1 ? "1ª Quincena" : numQ === 2 ? "2ª Quincena" : `${numQ}ª Quincena`;
          const subject = `📊 Recordatorio de cobro (${envioPrevio.fechaCobro}) · Presupuesto ${ordQ} ${MESES_CAP[periodo.month - 1]} ${periodo.year} (${formatMoneyMail(detalle.totales.total)})`;

          await db.collection("mail").doc(safeDocId).set({
            to: [emailQuincena],
            message: { subject, html },
            tipo: "presupuesto-quincena",
            envioKey,
            fechaCobro: envioPrevio.fechaCobro,
            periodo,
            origen: "cloud-function-auto",
            createdAt: FieldValue.serverTimestamp(),
          });

          const ahoraMs = Date.now();
          await db.collection("config").doc("reportesQuincenaEmail").set(
            {
              email: emailQuincena,
              activoDiasCobro: true,
              ultimoEnvio: {
                fecha: new Date(ahoraMs).toISOString(),
                timestamp: ahoraMs,
                quincena: periodo.quincena,
                year: periodo.year,
                month: periodo.month,
                periodoKey,
                fechaCobro: envioPrevio.fechaCobro,
                envioKey,
                total: detalle.totales.total,
                pendiente: detalle.totales.pendiente,
                itemsCount: detalle.items.length,
                messageId: safeDocId,
                destinatario: emailQuincena,
                origen: "cloud-function-auto",
              },
              ultimoEnvioPorFecha: {
                [envioKey]: {
                  fecha: new Date(ahoraMs).toISOString(),
                  timestamp: ahoraMs,
                  periodoKey,
                  destinatario: emailQuincena,
                  origen: "cloud-function-auto",
                },
              },
            },
            { merge: true }
          );
          console.log(`Correo de presupuesto quincenal (1 día antes del cobro ${envioPrevio.fechaCobro}) encolado para ${emailQuincena} (${periodoKey}).`);
        }
      }
    }
  }
);

// Lee una foto de factura/recibo con IA y devuelve los productos y precios
// encontrados en formato estructurado, para que el usuario los revise antes
// de guardarlos en Catálogo y Movimientos.
exports.escanearFactura = onCall({ secrets: [groqApiKey] }, async (request) => {
  if (!request.auth || request.auth.token.email !== ALLOWED_EMAIL) {
    throw new HttpsError("permission-denied", "No autorizado");
  }

  const { imageBase64, mediaType } = request.data || {};
  if (!imageBase64 || !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(mediaType)) {
    throw new HttpsError("invalid-argument", "Falta la imagen de la factura");
  }
  if (typeof imageBase64 !== "string" || imageBase64.length > 12_000_000) {
    throw new HttpsError("invalid-argument", "La imagen es demasiado grande. Intenta con una foto más pequeña.");
  }

  const prompt =
    'Lee esta imagen de una factura o recibo físico de supermercado o tienda y responde ÚNICAMENTE con JSON válido, sin Markdown, ' +
    'con esta estructura exacta: {"tienda": string|null, "fecha": "YYYY-MM-DD"|null, "total": number|null, ' +
    '"moneda": "DOP", "items": [{"nombre": string, "cantidad": number, "precioUnitario": number|null, "totalLinea": number|null}]}. ' +
    'Extrae el nombre de la tienda (ej. Bravo, La Sirena, Nacional), fecha, total a pagar y todos los artículos con cantidad y precio. ' +
    'Ignora datos bancarios, números de tarjeta, autorizaciones, NCF, RNC, e impuestos.';

  let resp;
  try {
    resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${groqApiKey.value()}`,
      },
      body: JSON.stringify({
        model: "llama-3.2-11b-vision-preview",
        max_tokens: 3500,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              {
                type: "image_url",
                image_url: {
                  url: `data:${mediaType};base64,${imageBase64}`,
                },
              },
            ],
          },
        ],
      }),
    });
  } catch (err) {
    throw new HttpsError("internal", "No se pudo contactar el servicio de IA: " + err.message);
  }

  const data = await resp.json().catch(() => ({}));

  if (!resp.ok) {
    throw new HttpsError("internal", data?.error?.message || `Error del servicio de visión (HTTP ${resp.status})`);
  }

  const rawText = data?.choices?.[0]?.message?.content || "";

  let parsed;
  try {
    const clean = rawText.replace(/```json|```/g, "").trim();
    parsed = JSON.parse(clean);
  } catch (err) {
    throw new HttpsError("internal", "No se pudo interpretar la respuesta de la IA. Intenta con una foto más clara.");
  }

  if (!Array.isArray(parsed.items)) parsed.items = [];
  parsed.items = parsed.items
    .filter((item) => item && typeof item.nombre === "string" && item.nombre.trim())
    .map((item) => ({
      nombre: item.nombre.trim(),
      cantidad: Number(item.cantidad) > 0 ? Number(item.cantidad) : 1,
      precioUnitario: Number.isFinite(Number(item.precioUnitario)) && item.precioUnitario != null ? Number(item.precioUnitario) : null,
      totalLinea: Number.isFinite(Number(item.totalLinea)) && item.totalLinea != null ? Number(item.totalLinea) : null,
    }));
  parsed.total = Number.isFinite(Number(parsed.total)) && parsed.total != null ? Number(parsed.total) : null;
  if (typeof parsed.tienda !== "string") parsed.tienda = null;
  if (typeof parsed.fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(parsed.fecha)) parsed.fecha = null;
  return parsed;
});

// Extrae nombre, precio e imagen de un producto a partir de la URL de su
// página en una tienda en línea. Se hace en el servidor (no en el
// navegador) porque casi ningún sitio permite que otra página lea su
// contenido directamente (CORS). Primero intenta leer metadatos estándar
// (Open Graph, JSON-LD) — rápido y gratis. Si no encuentra nada útil, usa
// la IA como respaldo para interpretar el HTML crudo.
function extraerConMetadatos(html) {
  const resultado = { nombre: null, precio: null, imagenUrl: null };

  // Open Graph / Twitter Card
  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  const ogImage = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  const twitterImage = html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
  const ogPrice = html.match(/<meta[^>]+property=["']product:price:amount["'][^>]+content=["']([^"']+)["']/i);
  if (ogTitle) resultado.nombre = ogTitle[1];
  if (ogImage) resultado.imagenUrl = ogImage[1];
  else if (twitterImage) resultado.imagenUrl = twitterImage[1];
  if (ogPrice) resultado.precio = parseFloat(ogPrice[1]);

  // itemprop="price" / data-price, otro patrón común en tiendas
  if (!resultado.precio) {
    const itempropPrice = html.match(/itemprop=["']price["'][^>]*content=["']([\d.,]+)["']/i) || html.match(/data-price=["']([\d.,]+)["']/i);
    if (itempropPrice) resultado.precio = parseFloat(itempropPrice[1].replace(/,/g, ""));
  }

  // JSON-LD (schema.org Product) — suele ser la fuente más confiable
  const ldMatches = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of ldMatches) {
    try {
      let data = JSON.parse(m[1]);
      if (Array.isArray(data)) data = data.find((d) => d["@type"] === "Product") || data[0];
      if (data && data["@graph"]) data = data["@graph"].find((d) => d["@type"] === "Product") || data;
      if (data && (data["@type"] === "Product" || data.name)) {
        if (!resultado.nombre && data.name) resultado.nombre = data.name;
        if (!resultado.imagenUrl && data.image) resultado.imagenUrl = Array.isArray(data.image) ? data.image[0] : data.image;
        const oferta = Array.isArray(data.offers) ? data.offers[0] : data.offers;
        if (!resultado.precio && oferta?.price) resultado.precio = parseFloat(oferta.price);
      }
    } catch (err) {
      // JSON-LD mal formado, se ignora y se sigue con el siguiente bloque
    }
  }

  return resultado;
}

// Junta las URLs de imagen candidatas de la página (todas las etiquetas
// <img>), descartando las que claramente son íconos/logos por su nombre de
// archivo, para dárselas a la IA como opciones entre las que elegir la foto
// principal del producto.
function candidatosDeImagen(html, baseUrl) {
  const candidatos = [];
  const imgMatches = html.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi);
  for (const m of imgMatches) {
    let src = m[1];
    if (!src || src.startsWith("data:")) continue;
    if (/logo|icon|sprite|favicon|placeholder/i.test(src)) continue;
    try {
      src = new URL(src, baseUrl).href;
    } catch (err) {
      continue;
    }
    if (!candidatos.includes(src)) candidatos.push(src);
    if (candidatos.length >= 15) break;
  }
  return candidatos;
}

// Lógica compartida de extracción — usada tanto por el botón manual
// "Importar desde URL" como por el proceso programado de actualización de
// precios, para no duplicar el código.
async function extraerDatosDeUrlCore(url, apiKeyValue) {
  let html;
  try {
    const resp = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; SmartFinanceBot/1.0)" } });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    html = await resp.text();
  } catch (err) {
    throw new Error("No se pudo abrir esa página: " + err.message);
  }

  // supermercadosrd.com muestra el mismo producto con precios de VARIOS
  // supermercados en una sola página — los metadatos genéricos (og:price,
  // JSON-LD) suelen apuntar al más barato de todos, no necesariamente a
  // Bravo. Para este dominio, se salta la extracción genérica y se va
  // directo a la IA con una instrucción específica de tomar el precio de
  // Bravo (no el "mejor precio" que muestra la página por defecto).
  const esSupermercadosRD = /supermercadosrd\.com/i.test(url);

  let resultado = esSupermercadosRD ? { nombre: null, precio: null, imagenUrl: null } : extraerConMetadatos(html);

  // Siempre se recopilan las imágenes candidatas de la página (no solo
  // cuando falta imagenUrl) — así el usuario puede elegir cuál usar en vez
  // de quedarse forzosamente con la que la IA o los metadatos adivinaron.
  const imagenesCandidatas = candidatosDeImagen(html, url);

  // Si los metadatos estándar no dieron nombre, precio, o imagen, se intenta
  // con IA como respaldo — mandándole el texto visible de la página y, si
  // sigue faltando la imagen, una lista de fotos candidatas para que elija
  // cuál es la principal del producto.
  if (!resultado.nombre || !resultado.precio || !resultado.imagenUrl) {
    const textoPlano = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 6000);

    const bloqueImagenes =
      imagenesCandidatas.length > 0
        ? `\n\nEstas son las URLs de imágenes encontradas en la página — si alguna es claramente la foto principal del producto, inclúyela como "imagenUrl" (copiada exacta, tal cual aparece aquí). Si ninguna parece ser del producto, pon null:\n${imagenesCandidatas.join("\n")}`
        : "";

    const instruccionPrecio = esSupermercadosRD
      ? 'Esta página compara el mismo producto en varios supermercados dominicanos (Sirena, Bravo, Merca Jumbo, Nacional, Jumbo, Carrefour, Plaza Lama, etc.), cada uno con su propio precio. IMPORTANTE: extrae específicamente el precio del supermercado "Bravo" (busca el bloque de texto donde aparece la palabra "Bravo" junto a un precio en pesos) — NO el precio más barato de la lista ni el primero que aparezca. Si Bravo no aparece entre los supermercados listados para este producto, pon null en "precio".'
      : "Extrae el nombre del producto y su precio en pesos dominicanos (solo el número, sin símbolo).";

    try {
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKeyValue,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-6",
          max_tokens: 400,
          messages: [
            {
              role: "user",
              content: `Este es el texto visible de la página de un producto de una tienda en línea. ${instruccionPrecio} Responde SOLO con JSON, sin explicación ni markdown: {"nombre": "...", "precio": 123.45, "imagenUrl": "..."}. Si no encuentras alguno de los campos, pon null en ese campo.\n\nTexto de la página:\n${textoPlano}${bloqueImagenes}`,
            },
          ],
        }),
      });
      const data = await resp.json();
      const textBlock = (data.content || []).find((c) => c.type === "text");
      const clean = (textBlock?.text || "").replace(/```json|```/g, "").trim();
      const parsedIA = JSON.parse(clean);
      resultado = {
        nombre: resultado.nombre || parsedIA.nombre || null,
        precio: resultado.precio || parsedIA.precio || null,
        imagenUrl: resultado.imagenUrl || parsedIA.imagenUrl || null,
      };
    } catch (err) {
      // Si falla el respaldo de IA, se devuelve lo que sí se pudo sacar de
      // los metadatos (puede ser parcial o vacío).
    }
  }

  return { ...resultado, imagenesCandidatas: imagenesCandidatas.slice(0, 10), urlReferencia: url };
}

exports.extraerProductoDeUrl = onCall({ secrets: [anthropicApiKey] }, async (request) => {
  if (!request.auth || request.auth.token.email !== ALLOWED_EMAIL) {
    throw new HttpsError("permission-denied", "No autorizado");
  }
  const { url } = request.data || {};
  if (!url) throw new HttpsError("invalid-argument", "Falta la URL del producto");

  try {
    return await extraerDatosDeUrlCore(url, anthropicApiKey.value());
  } catch (err) {
    throw new HttpsError("internal", err.message);
  }
});

// Busca un producto por NOMBRE (sin que el usuario tenga que ir a
// supermercadosrd.com y copiar la URL él mismo) — usa la herramienta de
// búsqueda web de Claude para encontrar la página exacta del producto en
// ese sitio, y luego reutiliza la misma lógica de extracción (precio de
// Bravo, imágenes candidatas) que ya usa extraerProductoDeUrl.
exports.buscarYExtraerProducto = onCall({ secrets: [anthropicApiKey], timeoutSeconds: 60 }, async (request) => {
  if (!request.auth || request.auth.token.email !== ALLOWED_EMAIL) {
    throw new HttpsError("permission-denied", "No autorizado");
  }
  const { nombreProducto } = request.data || {};
  if (!nombreProducto || !nombreProducto.trim()) throw new HttpsError("invalid-argument", "Falta el nombre del producto a buscar");

  let urlEncontrada = null;
  try {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": anthropicApiKey.value(),
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 2000,
        tools: [{ type: "web_search_20250305", name: "web_search" }],
        messages: [
          {
            role: "user",
            content: `Busca en supermercadosrd.com la página del producto "${nombreProducto.trim()}" — es un sitio dominicano que compara precios de supermercados (Sirena, Bravo, Nacional, etc.). Necesito la URL exacta de la página de ESE producto específico en supermercadosrd.com (las URLs de producto en ese sitio tienen el formato https://supermercadosrd.com/productos/nombre-del-producto/numero). Responde SOLO con la URL encontrada, sin explicación ni texto adicional. Si no encuentras un producto que coincida razonablemente, responde exactamente: NO_ENCONTRADO`,
          },
        ],
      }),
    });
    const data = await resp.json();
    const textBlocks = (data.content || []).filter((c) => c.type === "text");
    const textoCompleto = textBlocks.map((b) => b.text).join(" ").trim();
    const match = textoCompleto.match(/https:\/\/supermercadosrd\.com\/productos\/[^\s"'<>]+/);
    if (match) urlEncontrada = match[0];
  } catch (err) {
    throw new HttpsError("internal", "No se pudo buscar el producto: " + err.message);
  }

  if (!urlEncontrada) {
    throw new HttpsError("not-found", `No se encontró "${nombreProducto}" en supermercadosrd.com — intenta con un nombre más específico, o pega la URL directamente si ya la tienes.`);
  }

  try {
    return await extraerDatosDeUrlCore(urlEncontrada, anthropicApiKey.value());
  } catch (err) {
    throw new HttpsError("internal", err.message);
  }
});

// Descarga una imagen de producto desde el SERVIDOR (no desde el
// navegador) y la sube a Firebase Storage — evita el problema de CORS que
// bloquea al navegador cuando intenta descargar directo de CDNs de
// terceros (como el de superbravo.com.do) que no permiten peticiones
// cross-origin desde otros sitios.
exports.descargarImagenProducto = onCall({}, async (request) => {
  if (!request.auth || request.auth.token.email !== ALLOWED_EMAIL) {
    throw new HttpsError("permission-denied", "No autorizado");
  }
  const { productId, url } = request.data || {};
  if (!productId || !url) throw new HttpsError("invalid-argument", "Falta el ID del producto o la URL de la imagen");

  let response;
  try {
    response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; SmartFinanceBot/1.0)" } });
  } catch (err) {
    throw new HttpsError("internal", "No se pudo descargar esa imagen: " + err.message);
  }
  if (!response.ok) throw new HttpsError("internal", `No se pudo descargar la imagen (respuesta ${response.status})`);

  const contentType = response.headers.get("content-type") || "image/jpeg";
  if (!contentType.startsWith("image/")) throw new HttpsError("invalid-argument", "Esa URL no parece apuntar a una imagen");

  const buffer = Buffer.from(await response.arrayBuffer());
  const file = bucket.file(`productos/${productId}`);
  await file.save(buffer, { contentType, public: true });
  const downloadUrl = `https://storage.googleapis.com/${bucket.name}/productos/${productId}`;

  await db.collection("productos").doc(productId).update({ imageUrl: downloadUrl });
  return { imageUrl: downloadUrl };
});

// ---- Actualización automática de precios (programada) ----
// Corre todos los días a una hora fija, pero solo hace el trabajo real
// según la frecuencia que el usuario eligió en Configuración (diario,
// semanal, mensual) — comparando contra la última vez que corrió. Así el
// usuario puede cambiar la frecuencia desde la app sin necesitar
// redesplegar la función cada vez.
exports.actualizarPreciosAutomatico = onSchedule(
  { schedule: "every day 06:00", timeZone: "America/Santo_Domingo", secrets: [anthropicApiKey] },
  async () => {
    const configRef = db.collection("config").doc("actualizacionPreciosAuto");
    const configSnap = await configRef.get();
    const config = configSnap.exists ? configSnap.data() : null;
    if (!config?.activo) {
      console.log("Actualización automática de precios desactivada, no se hace nada.");
      return;
    }

    const ahora = new Date();
    const ultimaEjecucion = config.ultimaEjecucion ? config.ultimaEjecucion.toDate() : null;
    const diasDesdeUltima = ultimaEjecucion ? (ahora - ultimaEjecucion) / (1000 * 60 * 60 * 24) : Infinity;
    const diasMinimos = { diario: 1, semanal: 7, mensual: 28 }[config.frecuencia || "semanal"] || 7;
    if (diasDesdeUltima < diasMinimos - 0.5) {
      console.log(`Aún no toca actualizar (frecuencia: ${config.frecuencia}, última hace ${diasDesdeUltima.toFixed(1)} días).`);
      return;
    }

    // Solo se procesan los productos que se importaron desde una URL (con
    // urlReferencia guardada) — los que se agregaron manualmente no tienen
    // de dónde volver a consultar el precio.
    const productsSnap = await db.collection("products").where("urlReferencia", "!=", null).get();
    console.log(`Actualizando precios de ${productsSnap.size} producto(s) con URL de referencia.`);

    let actualizados = 0;
    let errores = 0;
    for (const doc of productsSnap.docs) {
      const producto = doc.data();
      try {
        const resultado = await extraerDatosDeUrlCore(producto.urlReferencia, anthropicApiKey.value());
        if (resultado.precio != null && resultado.precio !== producto.price) {
          await doc.ref.update({ price: resultado.precio, updatedAt: new Date().toISOString() });
          actualizados++;
        }
      } catch (err) {
        console.error(`Error actualizando "${producto.name}" (${doc.id}):`, err.message);
        errores++;
      }
      // Pequeña pausa entre productos para no saturar el sitio de origen ni
      // la API de IA con ráfagas de solicitudes.
      await new Promise((r) => setTimeout(r, 1500));
    }

    await configRef.set(
      { ultimaEjecucion: new Date(), ultimoResultado: { actualizados, errores, total: productsSnap.size } },
      { merge: true }
    );
    console.log(`Listo: ${actualizados} precio(s) actualizado(s), ${errores} error(es), de ${productsSnap.size} producto(s).`);
  }
);

// ---- Precio de combustible (RD) — actualización semanal automática ----
// El Ministerio de Industria, Comercio y Mipymes (MICM) publica cada
// semana (normalmente los viernes) un aviso con los precios de venta al
// público de la gasolina, pero no ofrece una API — así que se usa
// búsqueda web de Claude para encontrar el aviso más reciente y extraer
// los precios de Gasolina Premium y Regular.
exports.actualizarPrecioCombustible = onSchedule(
  { schedule: "every friday 20:00", timeZone: "America/Santo_Domingo", secrets: [anthropicApiKey] },
  async () => {
    try {
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": anthropicApiKey.value(),
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-6",
          max_tokens: 2000,
          tools: [{ type: "web_search_20250305", name: "web_search" }],
          messages: [
            {
              role: "user",
              content:
                'Busca el aviso semanal MÁS RECIENTE del Ministerio de Industria, Comercio y Mipymes (MICM) de República Dominicana con los precios de venta al público de los combustibles (normalmente se publica los viernes, vigente para la semana siguiente). Necesito específicamente el precio por galón de "Gasolina Premium" y "Gasolina Regular" en pesos dominicanos (RD$). Responde SOLO con JSON, sin explicación ni markdown: {"premium": 123.45, "regular": 123.45, "semana": "descripción breve de la semana que cubre, ej. 19 al 25 de septiembre 2026"}. Si no encuentras un aviso confiable y reciente, responde exactamente: NO_ENCONTRADO',
            },
          ],
        }),
      });
      const data = await resp.json();
      const textBlocks = (data.content || []).filter((c) => c.type === "text");
      const textoCompleto = textBlocks.map((b) => b.text).join(" ").trim();
      if (!textoCompleto) {
        // Respuesta vacía — normalmente porque se acabó el límite de
        // tokens en medio de las búsquedas web sin llegar a un texto
        // final, o porque la API devolvió un error. Se registra la
        // respuesta completa para poder diagnosticarlo.
        console.error("Respuesta sin texto utilizable. stop_reason:", data.stop_reason, "— respuesta completa:", JSON.stringify(data).slice(0, 2000));
        return;
      }
      if (textoCompleto.includes("NO_ENCONTRADO")) {
        console.log("No se encontró un aviso reciente de precios de combustible.");
        return;
      }
      const clean = textoCompleto.replace(/```json|```/g, "").trim();
      let parsed;
      try {
        parsed = JSON.parse(clean);
      } catch (parseErr) {
        console.error("No se pudo interpretar la respuesta como JSON. Texto recibido:", clean.slice(0, 1000));
        return;
      }
      if (parsed.premium == null && parsed.regular == null) {
        console.log("La IA no devolvió precios válidos.");
        return;
      }
      await db.collection("config").doc("combustible").set(
        {
          precios: { premium: parsed.premium ?? null, regular: parsed.regular ?? null },
          semana: parsed.semana || null,
          updatedAt: new Date(),
          actualizadoAutomaticamente: true,
        },
        { merge: true }
      );
      console.log(`Precios de combustible actualizados: Premium ${parsed.premium}, Regular ${parsed.regular} (${parsed.semana || "sin descripción de semana"}).`);
    } catch (err) {
      console.error("Error actualizando precio de combustible:", err.message);
    }
  }
);

// ---- Registrar gasto automáticamente desde un correo de notificación ----
// Pensado para recibir datos ya interpretados (monto, fecha, comercio,
// últimos 4 dígitos) desde un Google Apps Script que lee el Gmail del
// usuario y detecta correos de notificaciones@popularenlinea.com. No usa
// autenticación de Firebase (Apps Script no puede hacerlo fácilmente) —
// en su lugar, exige un secreto compartido que solo el script conoce.

function calcularFechaPagoTarjetaServer(tarjeta, fechaConsumoStr) {
  if (!tarjeta.fechaCorte) return null;
  const diasGracia = tarjeta.diasGracia || 22;
  const consumo = new Date(fechaConsumoStr + "T00:00:00");
  const year = consumo.getFullYear();
  const month = consumo.getMonth() + 1;

  const diasEnMesConsumo = new Date(year, month, 0).getDate();
  const diaCorteEsteMes = Math.min(tarjeta.fechaCorte, diasEnMesConsumo);
  const corteEsteMes = new Date(year, month - 1, diaCorteEsteMes);

  let cicloCierre;
  if (consumo <= corteEsteMes) {
    cicloCierre = corteEsteMes;
  } else {
    let nextMonth = month + 1;
    let nextYear = year;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    const diasEnMesSiguiente = new Date(nextYear, nextMonth, 0).getDate();
    const diaCorteSiguiente = Math.min(tarjeta.fechaCorte, diasEnMesSiguiente);
    cicloCierre = new Date(nextYear, nextMonth - 1, diaCorteSiguiente);
  }

  const fechaPago = new Date(cicloCierre);
  fechaPago.setDate(fechaPago.getDate() + diasGracia);
  const pad2 = (n) => String(n).padStart(2, "0");
  const toStr = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  return toStr(fechaPago);
}

exports.registrarGastoDesdeCorreo = onRequest({ secrets: [emailWebhookSecret] }, async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Método no permitido" });
    return;
  }
  if (req.get("x-webhook-secret") !== emailWebhookSecret.value()) {
    res.status(401).json({ error: "No autorizado" });
    return;
  }

  const { monto, fecha, comercio, ultimos4, estatus } = req.body || {};
  if (!monto || !fecha || !ultimos4) {
    res.status(400).json({ error: "Faltan datos (monto, fecha o últimos4)" });
    return;
  }

  // Respeta el interruptor configurado desde la app — si está apagado, no
  // se registra nada, aunque el Apps Script siga llamando cada 15 min.
  const configSnap = await db.collection("config").doc("integracionCorreo").get();
  const config = configSnap.exists() ? configSnap.data() : { activo: true, tarjetas: [] };
  const actualizarEstado = async (extra) => {
    await db
      .collection("estado")
      .doc("integracionCorreo")
      .set({ ultimaEjecucion: new Date(), ...extra }, { merge: true });
  };

  if (config.activo === false) {
    await actualizarEstado({ ultimoResultado: "inactivo" });
    res.status(200).json({ ok: true, omitido: true, motivo: "Integración desactivada desde la app" });
    return;
  }
  if (Array.isArray(config.tarjetas) && config.tarjetas.length > 0 && !config.tarjetas.includes(String(ultimos4))) {
    await actualizarEstado({ ultimoResultado: `tarjeta ${ultimos4} no está en la lista configurada` });
    res.status(200).json({ ok: true, omitido: true, motivo: `Tarjeta ${ultimos4} no está habilitada en la configuración` });
    return;
  }

  if (estatus && !/aprobada/i.test(estatus)) {
    await actualizarEstado({ ultimoResultado: "transacción no aprobada" });
    res.status(200).json({ ok: true, omitido: true, motivo: "Transacción no aprobada, no se registró" });
    return;
  }

  try {
    const tarjetasSnap = await db.collection("tarjetas").where("ultimos4", "==", String(ultimos4)).limit(1).get();
    if (tarjetasSnap.empty) {
      await actualizarEstado({ ultimoResultado: `tarjeta ${ultimos4} no encontrada`, errores: FieldValue.increment(1) });
      res.status(404).json({ error: `No se encontró ninguna tarjeta terminada en ${ultimos4}` });
      return;
    }
    const tarjetaDoc = tarjetasSnap.docs[0];
    const tarjeta = tarjetaDoc.data();

    // Protección contra duplicados: si el mismo correo se procesa dos
    // veces, no se crea el gasto otra vez.
    const idDeterministico = `correo_${ultimos4}_${fecha}_${monto}_${(comercio || "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 30)}`;
    const yaExisteSnap = await db.collection("movimientos").where("idOrigenCorreo", "==", idDeterministico).limit(1).get();
    if (!yaExisteSnap.empty) {
      await actualizarEstado({ ultimoResultado: "duplicado (ya existía)" });
      res.status(200).json({ ok: true, duplicado: true });
      return;
    }

    const fechaPagoTarjeta = calcularFechaPagoTarjetaServer(tarjeta, fecha);

    const movRef = await db.collection("movimientos").add({
      type: "Gasto",
      category: "Otros Gastos",
      amount: Number(monto),
      description: comercio || "",
      date: fecha,
      clasificacion: "Variable",
      metodoPago: "Tarjeta de crédito",
      tarjetaId: tarjetaDoc.id,
      tarjetaNombre: tarjeta.nombre || "",
      monedaTarjeta: "RDS",
      fechaPagoTarjeta,
      pagado: false,
      idOrigenCorreo: idDeterministico,
      origenAutomatico: "correo-popular",
      createdAt: new Date(),
    });

    await db.collection("puntosHistorial").add({
      motivo: `Gasto detectado automáticamente: ${comercio || "compra"}`,
      puntos: 10,
      tipo: "registro",
      movimientoId: movRef.id,
      fecha,
      createdAt: new Date(),
    });
    await db.collection("config").doc("puntos").set({ total: FieldValue.increment(10) }, { merge: true });

    await actualizarEstado({
      ultimoResultado: `registrado: ${comercio || "compra"} (${monto})`,
      correosRegistrados: FieldValue.increment(1),
    });
    res.status(200).json({ ok: true, movimientoId: movRef.id, fechaPagoTarjeta });
  } catch (err) {
    console.error("Error registrando gasto desde correo:", err);
    await actualizarEstado({ ultimoResultado: "error: " + (err.message || String(err)), errores: FieldValue.increment(1) }).catch(() => {});
    res.status(500).json({ error: err.message || String(err) });
  }
});

// ---- Asistente conversacional de finanzas (IA real: Gemini o Groq) ----
// Recibe un resumen financiero compacto y un historial corto. Devuelve JSON
// estructurado con { respuesta, tipoAccion, accion, intencionGasto, gasto }.
exports.preguntarAsistente = onCall(
  {
    region: "us-central1",
    cors: true,
    invoker: "public",
    timeoutSeconds: 60,
    secrets: [groqApiKey],
  },
  async (request) => {
    if (!request.auth || request.auth.token.email !== ALLOWED_EMAIL) {
      throw new HttpsError("permission-denied", "No autorizado");
    }
    const { pregunta, resumen, historial, categorias, tarjetas, prestamos, cuentas, ordenesCompra } = request.data || {};
    if (!pregunta || !resumen) {
      throw new HttpsError("invalid-argument", "Falta la pregunta o el resumen financiero");
    }

    const systemPrompt = `Eres el asistente financiero personal dentro de Smart Finance, una app de finanzas personales para una persona en República Dominicana. Respondes preguntas SOLO basándote en los datos reales que se te dan a continuación — nunca inventes cifras que no estén ahí. Si algo no está en los datos, dilo claramente en vez de adivinar. Sé conciso (2-4 oraciones normalmente, más solo si piden detalle). Usa RD$ para los montos. Habla en español, con un tono cercano, claro y práctico.

Responde ÚNICAMENTE con un objeto JSON válido (sin markdown alrededor ni texto extra) con esta estructura:
{"respuesta":"texto en Markdown","tipoAccion":"ninguna|consulta_prestamo|pago_prestamo|registrar_gasto|pago_tarjeta|agregar_orden_compra|optimizar_indicador|plan_deudas|recorte_gastos","accion":{},"intencionGasto":false,"gasto":{}}

Datos reales del usuario:
- Resumen: ${JSON.stringify(resumen)}
- Categorías válidas: ${JSON.stringify(Array.isArray(categorias) ? categorias : [])}
- Tarjetas: ${JSON.stringify(Array.isArray(tarjetas) ? tarjetas.slice(0, 15) : [])}
- Préstamos: ${JSON.stringify(Array.isArray(prestamos) ? prestamos.slice(0, 20) : [])}
- Cuentas: ${JSON.stringify(Array.isArray(cuentas) ? cuentas.slice(0, 15) : [])}
- Órdenes de compra: ${JSON.stringify(Array.isArray(ordenesCompra) ? ordenesCompra.slice(0, 3) : [])}`;

    const historialSeguro = (Array.isArray(historial) ? historial : [])
      .filter((mensaje) => ["user", "assistant"].includes(mensaje?.role) && typeof mensaje?.content === "string")
      .slice(-8)
      .map(({ role, content }) => ({ role, content: content.slice(0, 600) }));

    const parsearRespuestaIA = (textoBruto) => {
      const txt = String(textoBruto || "").trim();
      const matchJson = txt.match(/\{[\s\S]*\}/);
      if (matchJson) {
        try {
          const parsed = JSON.parse(matchJson[0]);
          if (parsed && typeof parsed.respuesta === "string") {
            return {
              respuesta: parsed.respuesta,
              tipoAccion: parsed.tipoAccion || (parsed.intencionGasto ? "registrar_gasto" : "ninguna"),
              accion: parsed.accion || undefined,
              intencionGasto: Boolean(parsed.intencionGasto),
              gasto: parsed.gasto || undefined,
            };
          }
        } catch {}
      }
      return {
        respuesta: txt || "No obtuve una respuesta clara, intenta de nuevo.",
        tipoAccion: "ninguna",
      };
    };

    try {
      // 1. Preferir Gemini si GEMINI_API_KEY está configurada en el entorno de la función
      const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
      if (geminiKey) {
        const contents = [
          ...historialSeguro.map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.content }],
          })),
          { role: "user", parts: [{ text: pregunta }] },
        ];
        const respGemini = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig: { responseMimeType: "application/json", temperature: 0.3 },
            }),
          }
        );
        if (respGemini.ok) {
          const dataG = await respGemini.json();
          const textoG = dataG?.candidates?.[0]?.content?.parts?.[0]?.text || "";
          if (textoG) return parsearRespuestaIA(textoG);
        }
      }

      // 2. Groq GPT-OSS 20B con el secreto existente GROQ_API_KEY
      const keyGroq = groqApiKey.value();
      if (!keyGroq) {
        throw new HttpsError("failed-precondition", "No hay clave de IA configurada en la Cloud Function (GROQ_API_KEY o GEMINI_API_KEY).");
      }

      const mensajes = [
        { role: "system", content: systemPrompt },
        ...historialSeguro,
        { role: "user", content: pregunta },
      ];

      let resp;
      let data;
      for (let intento = 0; intento < 2; intento++) {
        resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${keyGroq}`,
          },
          body: JSON.stringify({
            model: "openai/gpt-oss-20b",
            max_tokens: 700,
            response_format: { type: "json_object" },
            messages: mensajes,
          }),
        });
        data = await resp.json().catch(() => ({}));
        if (resp.status !== 429 || intento === 1) break;
        const esperaIndicada = Number(resp.headers.get("retry-after")) * 1000;
        const esperaMs = Math.min(Math.max(esperaIndicada || 1500, 1000), 5000);
        await new Promise((resolve) => setTimeout(resolve, esperaMs));
      }
      if (!resp.ok) {
        throw new HttpsError("internal", data?.error?.message || `Error de la API de Groq (HTTP ${resp.status})`);
      }
      const contenido = data?.choices?.[0]?.message?.content || "";
      return parsearRespuestaIA(contenido);
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      throw new HttpsError("internal", err.message || String(err));
    }
  }
);

// ---- Sincronización diaria a Google Drive para consultas desde Gemini ----
// Corre cada hora en punto (America/Santo_Domingo) y compara con la hora
// editable guardada en config/driveGeminiSync (por defecto 05:00 AM),
// permitiendo cambiar la hora o desactivarla desde Configuración sin redesplegar.

function horaActualEnRD(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t)?.value || "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hourNum = Number(get("hour")) % 24;
  const minNum = Number(get("minute"));
  return {
    fechaStr: `${year}-${month}-${day}`,
    mesPrefix: `${year}-${month}`,
    hourNum,
    minNum,
    hhmm: `${pad2Mail(hourNum)}:${pad2Mail(minNum)}`,
  };
}

function fmtRDDoc(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return `RD$${v.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

async function construirResumenFinancieroFirestore(cfg = {}) {
  const sec = {
    cuentas: true,
    tarjetas: true,
    combustible: true,
    serviciosYContratos: true,
    prestamos: true,
    segurosYActivos: true,
    movimientosRecientes: true,
    ...(cfg.secciones || {}),
  };

  const ahora = new Date();
  const rd = horaActualEnRD(ahora);
  const [
    cuentas,
    tarjetas,
    movimientos,
    prestamos,
    contratos,
    membresias,
    seguros,
    activos,
    fuentesIngreso,
    planCombSnap,
    diasCobroSnap,
  ] = await Promise.all([
    getAll("cuentas"),
    getAll("tarjetas"),
    getAll("movimientos"),
    getAll("prestamos"),
    getAll("contratos"),
    getAll("membresias"),
    getAll("seguros"),
    getAll("activos"),
    getAll("fuentesIngreso"),
    db.collection("config").doc("planCombustible").get(),
    db.collection("config").doc("diasCobro").get(),
  ]);

  const planComb = planCombSnap.exists ? planCombSnap.data() : null;
  const diasCobro = diasCobroSnap.exists && Array.isArray(diasCobroSnap.data()?.dias)
    ? diasCobroSnap.data().dias
    : [15, 30];

  const movsMes = movimientos.filter((m) => String(m.date || "").startsWith(rd.mesPrefix));
  const totalGastosMes = movsMes
    .filter((m) => m.type === "Gasto")
    .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);
  const totalIngresosMes = movsMes
    .filter((m) => m.type === "Ingreso")
    .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);

  const fechaLegible = new Intl.DateTimeFormat("es-DO", {
    timeZone: "America/Santo_Domingo",
    dateStyle: "full",
    timeStyle: "short",
  }).format(ahora);

  const lineas = [];
  lineas.push("SMARTFINANCE — RESUMEN FINANCIERO PARA CONSULTAS GEMINI");
  lineas.push(`Actualizado: ${fechaLegible} (Hora República Dominicana)`);
  lineas.push(`Sincronización programada: ${cfg.activo !== false ? `Activa diariamente a las ${cfg.hora || "05:00"}` : "Pausada"}`);
  lineas.push(`Fecha de referencia: ${rd.fechaStr}`);
  lineas.push("");

  lineas.push("=== RESUMEN DEL MES ACTUAL ===");
  lineas.push(`- Total gastos registrados este mes (${rd.mesPrefix}): ${fmtRDDoc(totalGastosMes)}`);
  lineas.push(`- Total ingresos registrados este mes: ${fmtRDDoc(totalIngresosMes)}`);
  lineas.push(`- Días de cobro configurados: ${diasCobro.join(" y ")}`);
  const fuentesActivas = fuentesIngreso.filter((f) => f.activo !== false);
  if (fuentesActivas.length > 0) {
    lineas.push(
      `- Fuentes de ingreso activas: ${fuentesActivas
        .map((f) => `${f.nombre || f.tipo || "Ingreso"} (${fmtRDDoc(f.montoNeto || f.monto || 0)})`)
        .join(", ")}`
    );
  }
  lineas.push("");

  if (sec.cuentas) {
    lineas.push("=== CUENTAS Y SALDOS ===");
    if (cuentas.length === 0) {
      lineas.push("- No hay cuentas registradas.");
    } else {
      for (const c of cuentas) {
        let saldo = Number(c.saldoInicial) || 0;
        for (const m of movimientos) {
          const monto = Number(m.amount) || 0;
          if (m.cuentaDestinoId === c.id && m.type === "Ingreso") saldo += monto;
          if (m.cuentaOrigenId === c.id && m.type === "Gasto") saldo -= monto;
          if (m.cuentaDestinoId === c.id && m.type === "Transferencia") saldo += monto;
          if (m.cuentaOrigenId === c.id && m.type === "Transferencia") saldo -= monto;
        }
        lineas.push(`- ${c.nombre || "Cuenta"} (${c.entidadName || c.banco || c.tipo || "Banco"}): ${fmtRDDoc(saldo)}`);
      }
    }
    lineas.push("");
  }

  if (sec.tarjetas) {
    lineas.push("=== TARJETAS DE CRÉDITO, CORTES Y PAGOS ===");
    const tarjetasActivas = tarjetas.filter((t) => t.estado !== "Cancelada");
    if (tarjetasActivas.length === 0) {
      lineas.push("- No hay tarjetas activas.");
    } else {
      for (const t of tarjetasActivas) {
        const nombre = t.alias || t.nombre || "Tarjeta";
        const consumosMes = movsMes
          .filter((m) => m.type === "Gasto" && m.tarjetaId === t.id)
          .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);
        lineas.push(
          `- ${nombre} (${t.entidadName || t.banco || "Banco"}): corte día ${t.fechaCorte || "N/D"}, pago día ${t.fechaPago || "N/D"}, consumos mes ${fmtRDDoc(consumosMes)}${t.limite ? `, límite ${fmtRDDoc(t.limite)}` : ""}.`
        );
      }
    }
    lineas.push("");
  }

  if (sec.combustible) {
    lineas.push("=== PLAN SEMANAL DE COMBUSTIBLE (TRABAJO) ===");
    if (!planComb?.activo) {
      lineas.push("- Plan semanal de combustible no activado.");
    } else {
      const catNom = String(planComb.categoriaNombre || "Combustible").toLowerCase();
      const movsComb = movsMes.filter((m) => {
        if (m.type !== "Gasto") return false;
        const c = String(m.category || "").toLowerCase();
        return c === catNom || /^(combustible|gasolina|gasoil|di[eé]sel)$/.test(c);
      });
      const gastadoTrabajo = movsComb
        .filter((m) => m.combustibleTipo !== "extra")
        .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);
      const gastadoExtra = movsComb
        .filter((m) => m.combustibleTipo === "extra")
        .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);
      const presup = Number(planComb.presupuestoMensual) || 0;
      const restante = Math.max(0, presup - gastadoTrabajo);
      const cargas = Number(planComb.cargasPorMes) || 4;
      lineas.push(`- Presupuesto mensual rutina trabajo: ${fmtRDDoc(presup)} (${cargas} cargas de ${fmtRDDoc(presup / cargas)}).`);
      lineas.push(`- Gastado trabajo este mes: ${fmtRDDoc(gastadoTrabajo)}.`);
      lineas.push(`- Disponible trabajo este mes: ${fmtRDDoc(restante)}.`);
      if (gastadoExtra > 0) {
        lineas.push(`- Viajes extra (fuera de rutina): ${fmtRDDoc(gastadoExtra)}.`);
      }
    }
    lineas.push("");
  }

  if (sec.serviciosYContratos) {
    lineas.push("=== SERVICIOS, CONTRATOS Y MEMBRESÍAS ===");
    const contratosAct = contratos.filter((c) => c.estado !== "Cancelado" && c.activo !== false);
    const membAct = membresias.filter((m) => m.estado !== "Cancelada" && m.activo !== false);
    if (contratosAct.length === 0 && membAct.length === 0) {
      lineas.push("- Sin servicios ni membresías activas.");
    } else {
      for (const c of contratosAct) {
        lineas.push(`- Servicio: ${c.nombre || c.proveedor || "Servicio"} — ${fmtRDDoc(c.monto || c.montoEstimado || 0)}, día de pago ${c.diaPago || "N/D"}.`);
      }
      for (const m of membAct) {
        lineas.push(`- Membresía: ${m.nombre || "Suscripción"} — ${fmtRDDoc(m.monto || m.costo || 0)}, día de pago ${m.diaPago || "N/D"}.`);
      }
    }
    lineas.push("");
  }

  if (sec.prestamos) {
    lineas.push("=== PRÉSTAMOS ACTIVOS ===");
    const prestAct = prestamos.filter((p) => p.estado === "Activo");
    if (prestAct.length === 0) {
      lineas.push("- Sin préstamos activos.");
    } else {
      for (const p of prestAct) {
        lineas.push(`- ${p.nombre || p.entidadName || "Préstamo"}: cuota ${fmtRDDoc(p.cuotaMensual || p.cuota || 0)}, día de pago ${p.diaPago || "N/D"}.`);
      }
    }
    lineas.push("");
  }

  if (sec.segurosYActivos) {
    lineas.push("=== SEGUROS Y ACTIVOS ===");
    const segAct = seguros.filter((s) => s.estado !== "Cancelado" && s.activo !== false);
    for (const s of segAct) {
      lineas.push(`- Seguro: ${s.nombre || s.aseguradora || "Póliza"} — cuota ${fmtRDDoc(s.cuota || s.prima || 0)}, vence ${s.fechaVencimiento || "N/D"}.`);
    }
    for (const a of activos) {
      lineas.push(`- Activo: ${a.nombre || [a.marca, a.modelo].filter(Boolean).join(" ") || "Bien"} (${a.tipo || "General"}).`);
    }
    if (segAct.length === 0 && activos.length === 0) {
      lineas.push("- Sin seguros ni activos registrados.");
    }
    lineas.push("");
  }

  if (sec.movimientosRecientes) {
    lineas.push("=== ÚLTIMOS 15 MOVIMIENTOS ===");
    const recientes = [...movimientos]
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))
      .slice(0, 15);
    for (const m of recientes) {
      lineas.push(
        `- ${m.date || "S/F"} | ${m.type || "Gasto"} | ${m.category || "General"} | ${fmtRDDoc(m.amount || 0)}${m.metodoPago ? ` | ${m.metodoPago}` : ""}${m.description ? ` | ${m.description}` : ""}`
      );
    }
    lineas.push("");
  }

  return { contenido: lineas.join("\n"), rd };
}

async function obtenerAccessTokenServiceAccountDrive() {
  try {
    const resp = await fetch(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
      { headers: { "Metadata-Flavor": "Google" } }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    return data?.access_token || null;
  } catch {
    return null;
  }
}

exports.sincronizarResumenDriveGemini = onSchedule(
  { schedule: "0 * * * *", timeZone: "America/Santo_Domingo" },
  async () => {
    const cfgRef = db.collection("config").doc("driveGeminiSync");
    const snap = await cfgRef.get();
    const cfg = snap.exists ? snap.data() : { activo: true, hora: "05:00" };

    if (cfg?.activo === false) {
      console.log("Sincronización Drive/Gemini pausada por configuración.");
      return;
    }

    const rd = horaActualEnRD(new Date());
    const horaObjetivo = Number(String(cfg?.hora || "05:00").split(":")[0]);
    if (!Number.isFinite(horaObjetivo) || rd.hourNum !== horaObjetivo) {
      return;
    }
    if (cfg?.ultimaFechaProgramada === rd.fechaStr) {
      return;
    }

    const { contenido } = await construirResumenFinancieroFirestore(cfg);
    await db.collection("config").doc("driveGeminiSyncSnapshot").set({
      contenido,
      fechaStr: rd.fechaStr,
      horaEjecutada: rd.hhmm,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const fileId = String(cfg?.fileId || "").trim();
    if (!fileId) {
      await cfgRef.set(
        {
          ultimaSincronizacion: new Date().toISOString(),
          ultimaFechaProgramada: rd.fechaStr,
          ultimoOrigen: "programado_cloud_function",
          ultimoEstado: "snapshot_sin_documento",
          ultimoError: "Falta vincular un Google Doc en Configuración para escribir directo en Drive.",
        },
        { merge: true }
      );
      return;
    }

    const token = await obtenerAccessTokenServiceAccountDrive();
    if (!token) {
      await cfgRef.set(
        {
          ultimaSincronizacion: new Date().toISOString(),
          ultimaFechaProgramada: rd.fechaStr,
          ultimoOrigen: "programado_cloud_function",
          ultimoEstado: "snapshot_listo",
          ultimoError: "Snapshot generado; comparte el Google Doc con la cuenta de servicio o usa Apps Script.",
        },
        { merge: true }
      );
      return;
    }

    const patchRes = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,webViewLink`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "text/plain; charset=UTF-8",
        },
        body: contenido,
      }
    );

    if (!patchRes.ok) {
      const errBody = await patchRes.text().catch(() => "");
      console.error("Error actualizando Google Doc desde Cloud Function:", patchRes.status, errBody.slice(0, 400));
      await cfgRef.set(
        {
          ultimaSincronizacion: new Date().toISOString(),
          ultimaFechaProgramada: rd.fechaStr,
          ultimoOrigen: "programado_cloud_function",
          ultimoEstado: "error",
          ultimoError: `Google Drive respondió HTTP ${patchRes.status}. Comparte el documento como Editor con la cuenta de servicio del proyecto o usa el Apps Script.`,
        },
        { merge: true }
      );
      return;
    }

    await cfgRef.set(
      {
        ultimaSincronizacion: new Date().toISOString(),
        ultimaFechaProgramada: rd.fechaStr,
        ultimoOrigen: "programado_cloud_function",
        ultimoEstado: "ok",
        ultimoError: null,
      },
      { merge: true }
    );
    console.log(`Resumen financiero sincronizado a Google Drive (${fileId}) a las ${rd.hhmm} RD.`);
  }
);

exports.obtenerResumenFinancieroGemini = onRequest(
  { secrets: [emailWebhookSecret], cors: false },
  async (req, res) => {
    const provided = String(req.get("x-webhook-secret") || "");
    const expected = String(emailWebhookSecret.value() || "");
    if (!expected || provided.length !== expected.length || provided !== expected) {
      res.status(401).json({ ok: false, error: "No autorizado" });
      return;
    }

    const cfgRef = db.collection("config").doc("driveGeminiSync");
    const snap = await cfgRef.get();
    const cfg = snap.exists ? snap.data() : { activo: true, hora: "05:00", nombreDocumento: "SmartFinance - Resumen Financiero" };

    const force = String(req.query.force || "") === "1";
    const markSynced = String(req.query.markSynced || "") === "1";
    const rd = horaActualEnRD(new Date());
    const horaObjetivo = Number(String(cfg?.hora || "05:00").split(":")[0]);
    const activo = cfg?.activo !== false;
    const debeSincronizar = force || (activo && rd.hourNum === horaObjetivo && cfg?.ultimaFechaProgramada !== rd.fechaStr);

    if (!debeSincronizar) {
      res.json({
        ok: true,
        activo,
        debeSincronizar: false,
        horaConfigurada: cfg?.hora || "05:00",
        horaActualRD: rd.hhmm,
      });
      return;
    }

    const { contenido } = await construirResumenFinancieroFirestore(cfg);
    if (markSynced) {
      const fileIdOverride = typeof req.body?.fileId === "string" && req.body.fileId.trim() ? req.body.fileId.trim() : null;
      const fileUrlOverride = typeof req.body?.fileUrl === "string" && req.body.fileUrl.trim() ? req.body.fileUrl.trim() : null;
      await cfgRef.set(
        {
          ...(fileIdOverride ? { fileId: fileIdOverride } : {}),
          ...(fileUrlOverride ? { fileUrl: fileUrlOverride } : {}),
          ultimaSincronizacion: new Date().toISOString(),
          ultimaFechaProgramada: rd.fechaStr,
          ultimoOrigen: "apps_script",
          ultimoEstado: "ok",
          ultimoError: null,
        },
        { merge: true }
      );
    }

    res.json({
      ok: true,
      activo,
      debeSincronizar: true,
      horaConfigurada: cfg?.hora || "05:00",
      horaActualRD: rd.hhmm,
      nombreDocumento: cfg?.nombreDocumento || "SmartFinance - Resumen Financiero",
      fileId: cfg?.fileId || "",
      contenido,
      fechaStr: rd.fechaStr,
    });
  }
);

// --- Servidor MCP remoto de solo lectura para conectar con Claude (OAuth 2.1 + PKCE) ---
const { createMcpHandlers } = require("./mcpServer");
const mcpHandlers = createMcpHandlers({ db, FieldValue });

function requireVerifiedOwner(request) {
  if (
    !request.auth ||
    request.auth.token?.email_verified !== true ||
    request.auth.token?.email !== ALLOWED_EMAIL
  ) {
    throw new HttpsError("permission-denied", "Solo el propietario verificado puede gestionar el conector MCP.");
  }
}

exports.mcpServer = onRequest({ region: "us-central1", cors: false, maxInstances: 10 }, async (req, res) => {
  try {
    await mcpHandlers.handleRequest(req, res);
  } catch (err) {
    console.error("Error en mcpServer:", err?.message || err);
    if (!res.headersSent) {
      res.status(500).json({ error: "server_error", error_description: "Error interno del servidor MCP." });
    }
  }
});

exports.obtenerEstadoMcpClaude = onCall(async (request) => {
  requireVerifiedOwner(request);
  return mcpHandlers.obtenerEstadoMcp();
});

exports.guardarConfigMcpClaude = onCall(async (request) => {
  requireVerifiedOwner(request);
  try {
    return await mcpHandlers.guardarConfigMcp(request.data || {});
  } catch (err) {
    throw new HttpsError("invalid-argument", err?.message || "No se pudo guardar la configuración MCP.");
  }
});

exports.revocarSesionesMcpClaude = onCall(async (request) => {
  requireVerifiedOwner(request);
  return mcpHandlers.revocarSesionesMcp();
});


