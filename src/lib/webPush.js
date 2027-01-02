import { auth } from "../firebase";
import {
  fechaStrEnZona,
  periodoActualConfigurado,
  rangoFechasQuincenaConfigurado,
} from "./quincenaConfig";

function buildApiUrl(path) {
  const base = (import.meta?.env?.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
  return base ? `${base}${path}` : path;
}

export function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function detectarEntornoPush() {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      isSupported: false,
      isIOS: false,
      isStandalone: false,
      permission: "unsupported",
    };
  }
  const ua = (navigator.userAgent || "").toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.navigator.standalone === true;
  const hasNotification = typeof Notification !== "undefined";
  const isSupported =
    "serviceWorker" in navigator && "PushManager" in window && hasNotification;

  return {
    isSupported,
    isIOS,
    isStandalone,
    permission: hasNotification ? Notification.permission : "unsupported",
  };
}

export function obtenerEtiquetaDispositivo() {
  if (typeof navigator === "undefined") return "Dispositivo";
  const ua = navigator.userAgent || "";
  if (/iphone/i.test(ua)) return "iPhone";
  if (/ipad/i.test(ua)) return "iPad";
  if (/android/i.test(ua)) return "Android";
  if (/mac/i.test(ua)) return "Mac";
  if (/windows/i.test(ua)) return "Windows";
  return "Navegador";
}

async function getAuthHeaders() {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Inicia sesión para gestionar las notificaciones push.");
  }
  const token = await user.getIdToken();
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export async function obtenerClavePublicaPush() {
  let res;
  try {
    res = await fetch(buildApiUrl("/api/push/public-key"), { cache: "no-store" });
  } catch {
    const err = new Error("No se pudo conectar con el servidor de notificaciones.");
    err.code = "PUSH_BACKEND_UNAVAILABLE";
    throw err;
  }

  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    const err = new Error(
      `Este acceso (${window.location.hostname}) no tiene el servicio Push activo en el servidor.`
    );
    err.code = "PUSH_BACKEND_UNAVAILABLE";
    throw err;
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.publicKey) {
    const err = new Error(
      data?.error ||
        `No se pudo obtener la clave pública de notificaciones (HTTP ${res.status}).`
    );
    if (res.status === 404 || res.status === 405 || res.status === 501) {
      err.code = "PUSH_BACKEND_UNAVAILABLE";
    }
    throw err;
  }
  return data; // { publicKey, ephemeralKeys }
}

export async function mostrarNotificacionLocal({
  title = "Smart Finance",
  body = "Las notificaciones locales están funcionando en este dispositivo.",
  url = "./?tab=configuracion",
  tag = "smart-finance-local-test",
} = {}) {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    throw new Error("Este navegador no admite notificaciones.");
  }
  if (Notification.permission !== "granted") {
    throw new Error("Primero otorga permiso para mostrar notificaciones.");
  }
  const options = {
    body,
    icon: "./icon-192.png",
    badge: "./icon-192.png",
    tag,
    renotify: true,
    data: { url },
  };
  if ("serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === "function") {
        await reg.showNotification(title, options);
        return true;
      }
    } catch {}
  }
  new Notification(title, options);
  return true;
}

export async function obtenerSuscripcionActual() {
  const env = detectarEntornoPush();
  if (!env.isSupported) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function obtenerEstadoPushServidor() {
  if (!auth.currentUser) {
    return { subscribedCount: 0, ephemeralKeys: false, backendAvailable: false };
  }
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(buildApiUrl("/api/push/status"), { headers, cache: "no-store" });
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (!res.ok || !ct.includes("application/json")) {
      return { subscribedCount: 0, ephemeralKeys: false, backendAvailable: false };
    }
    const data = await res.json();
    return { ...data, backendAvailable: true };
  } catch {
    return { subscribedCount: 0, ephemeralKeys: false, backendAvailable: false };
  }
}

async function registrarSuscripcionEnServidor(subscription) {
  const headers = await getAuthHeaders();
  const jsonSub = subscription.toJSON();
  const res = await fetch(buildApiUrl("/api/push/subscribe"), {
    method: "POST",
    headers,
    body: JSON.stringify({
      subscription: jsonSub,
      deviceLabel: obtenerEtiquetaDispositivo(),
    }),
  });
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  const data = ct.includes("application/json") ? await res.json().catch(() => ({})) : {};
  if (!res.ok || !data?.ok) {
    const err = new Error(data?.error || `No se pudo registrar el dispositivo en el servidor (HTTP ${res.status}).`);
    if (!ct.includes("application/json") || res.status === 404) {
      err.code = "PUSH_BACKEND_UNAVAILABLE";
    }
    throw err;
  }
  return data;
}

export async function activarNotificacionesPush() {
  const env = detectarEntornoPush();
  if (typeof Notification === "undefined") {
    if (env.isIOS && !env.isStandalone) {
      throw new Error("En iPhone primero agrega la app a tu pantalla de inicio y ábrela desde ese ícono.");
    }
    throw new Error("Este navegador no admite notificaciones.");
  }

  // En iOS Safari el permiso debe solicitarse directamente desde el toque del usuario (sin awaits previos)
  let permission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  if (permission !== "granted") {
    throw new Error(
      permission === "denied"
        ? "Las notificaciones están bloqueadas en los ajustes del navegador o de tu iPhone."
        : "No se otorgó permiso para enviar notificaciones."
    );
  }

  if (!env.isSupported) {
    return {
      mode: "local",
      subscription: null,
      ephemeralKeys: false,
      subscribedCount: 0,
      warning: "Permiso concedido. En este navegador solo están disponibles las notificaciones locales mientras la app esté abierta.",
    };
  }

  let keyData;
  try {
    keyData = await obtenerClavePublicaPush();
  } catch (err) {
    if (err?.code === "PUSH_BACKEND_UNAVAILABLE") {
      return {
        mode: "local",
        subscription: null,
        ephemeralKeys: false,
        subscribedCount: 0,
        warning:
          "Permiso concedido en este dispositivo, pero este acceso no tiene conectado el servidor Push para enviar avisos con la app cerrada. Puedes probar las notificaciones locales aquí mismo; para avisos en segundo plano abre la app publicada con servidor.",
      };
    }
    throw err;
  }

  const { publicKey, ephemeralKeys } = keyData;
  const reg = await navigator.serviceWorker.ready;

  let sub = await reg.pushManager.getSubscription();
  const targetKey = urlBase64ToUint8Array(publicKey);

  // Si la clave VAPID cambió (p. ej. reinicio con claves temporales), renovamos suscripción
  if (sub && sub.options?.applicationServerKey) {
    const existing = new Uint8Array(sub.options.applicationServerKey);
    const sameKey =
      existing.length === targetKey.length &&
      existing.every((byte, idx) => byte === targetKey[idx]);
    if (!sameKey) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
  }

  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: targetKey,
    });
  }

  const serverRes = await registrarSuscripcionEnServidor(sub);
  return {
    mode: "push",
    subscription: sub,
    ephemeralKeys: Boolean(ephemeralKeys || serverRes?.ephemeralKeys),
    subscribedCount: serverRes?.subscribedCount || 1,
  };
}

export async function desactivarNotificacionesPush() {
  const env = detectarEntornoPush();
  if (!env.isSupported) return { ok: true };
  const sub = await obtenerSuscripcionActual();
  if (!sub) return { ok: true };

  const endpoint = sub.endpoint;
  try {
    const headers = await getAuthHeaders();
    await fetch(buildApiUrl("/api/push/unsubscribe"), {
      method: "DELETE",
      headers,
      body: JSON.stringify({ endpoint }),
    });
  } catch {
    // Continuar con la cancelación local aunque falle la red
  }
  await sub.unsubscribe().catch(() => {});
  return { ok: true };
}

export async function enviarPushPrueba(endpoint = null) {
  const headers = await getAuthHeaders();
  let res;
  try {
    res = await fetch(buildApiUrl("/api/push/test"), {
      method: "POST",
      headers,
      body: JSON.stringify(endpoint ? { endpoint } : {}),
    });
  } catch {
    await mostrarNotificacionLocal();
    return { ok: true, mode: "local" };
  }
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!ct.includes("application/json")) {
    await mostrarNotificacionLocal();
    return { ok: true, mode: "local" };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    if (res.status === 404 && !endpoint) {
      await mostrarNotificacionLocal();
      return { ok: true, mode: "local" };
    }
    throw new Error(data?.error || "No se pudo enviar la notificación de prueba.");
  }
  return { ...data, mode: "push" };
}

export async function reasegurarSuscripcionPush() {
  const env = detectarEntornoPush();
  if (!env.isSupported || env.permission !== "granted" || !auth.currentUser) {
    return null;
  }
  try {
    const [{ publicKey }, reg] = await Promise.all([
      obtenerClavePublicaPush(),
      navigator.serviceWorker.ready,
    ]);
    let sub = await reg.pushManager.getSubscription();
    if (!sub) return null;

    const targetKey = urlBase64ToUint8Array(publicKey);
    if (sub.options?.applicationServerKey) {
      const existing = new Uint8Array(sub.options.applicationServerKey);
      const sameKey =
        existing.length === targetKey.length &&
        existing.every((byte, idx) => byte === targetKey[idx]);
      if (!sameKey) {
        await sub.unsubscribe().catch(() => {});
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: targetKey,
        });
      }
    }
    return await registrarSuscripcionEnServidor(sub);
  } catch {
    return null;
  }
}

function fechaLocalStr(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function diasHastaDiaMes(diaMes) {
  const dia = Number(diaMes);
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const diasEnMes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
  let target = new Date(hoy.getFullYear(), hoy.getMonth(), Math.min(dia, diasEnMes));
  if (target < hoy) {
    const diasEnSig = new Date(hoy.getFullYear(), hoy.getMonth() + 2, 0).getDate();
    target = new Date(hoy.getFullYear(), hoy.getMonth() + 1, Math.min(dia, diasEnSig));
  }
  return Math.round((target.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
}

export function construirResumenRecordatoriosPush({
  config,
  eventos = [],
  tarjetas = [],
  prestamos = [],
  membresias = [],
  contratos = [],
  seguros = [],
  diasCobro = [15, 30],
  ingresosReportados = [],
  efectivo = null,
}) {
  const items = [];
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const hoyStr = fechaLocalStr(hoy);
  const hoyZonaStr = fechaStrEnZona(new Date());
  const manana = new Date(hoy);
  manana.setDate(manana.getDate() + 1);
  const mananaStr = fechaLocalStr(manana);

  const pagosActivos = config?.pagos !== false;
  const superActivo = config?.supermercado !== false;

  // Tarea asignada a Sofía (Asistente Personal): en días de cobro notificar para reportar el ingreso neto de la quincena
  try {
    const periodoAct = periodoActualConfigurado(diasCobro);
    if (periodoAct) {
      const rango = rangoFechasQuincenaConfigurado(
        periodoAct.year,
        periodoAct.month,
        periodoAct.quincena,
        diasCobro
      );
      const pKey = `${periodoAct.year}-${periodoAct.month}-${periodoAct.quincena}`;
      const yaReportado = (Array.isArray(ingresosReportados) ? ingresosReportados : []).some(
        (r) =>
          r &&
          (r.periodoKey === pKey ||
            (Number(r.year) === periodoAct.year &&
              Number(r.month) === periodoAct.month &&
              String(r.quincena || "").toUpperCase() === periodoAct.quincena))
      );
      if (rango?.fechaInicio === hoyZonaStr && !yaReportado) {
        const MESES = [
          "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
          "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
        ];
        const mesNombre = MESES[(periodoAct.month || 1) - 1] || "";
        items.push({
          id: `reportar-ingreso-${pKey}`,
          tipo: "pago",
          titulo: `Sofía · Día de cobro: reporta tu ingreso neto (${mesNombre} ${periodoAct.quincena})`,
          cuando: "hoy",
          url: "./?tab=notificaciones&reportarIngreso=1",
        });
      }
    }
  } catch {}

  if (pagosActivos && efectivo) {
    items.push({
      id: `efectivo-quincena-${efectivo.periodoKey}`,
      tipo: "pago",
      titulo: `Saca RD$${efectivo.total.toLocaleString("es")} en efectivo: ${efectivo.partidas.map((p) => p.nombre).join(", ")}`,
      cuando: efectivo.esManana ? "mañana" : "hoy",
      url: "./?tab=checklist-pagos",
    });
  }

  if (pagosActivos) {
    for (const t of tarjetas || []) {
      const d = diasHastaDiaMes(t.diaPago);
      if (d === 0 || d === 1) {
        items.push({
          id: `tc-${t.id}`,
          tipo: "pago",
          titulo: `Pago tarjeta: ${t.nombre || "Tarjeta"}`,
          cuando: d === 0 ? "hoy" : "mañana",
          url: "./?tab=checklist-pagos",
        });
      }
    }
    for (const p of prestamos || []) {
      if (p.estado === "Pagado" || p.estado === "Saldado") continue;
      const d = diasHastaDiaMes(p.diaPago);
      if (d === 0 || d === 1) {
        items.push({
          id: `pr-${p.id}`,
          tipo: "pago",
          titulo: `Cuota préstamo: ${p.concepto || p.entidadName || "Préstamo"}`,
          cuando: d === 0 ? "hoy" : "mañana",
          url: "./?tab=checklist-pagos",
        });
      }
    }
    for (const m of membresias || []) {
      if (m.estado === "Cancelada" || m.estado === "Inactiva") continue;
      const d = diasHastaDiaMes(m.diaCobro || m.diaPago);
      if (d === 0 || d === 1) {
        items.push({
          id: `mb-${m.id}`,
          tipo: "pago",
          titulo: `Membresía: ${m.nombre || "Suscripción"}`,
          cuando: d === 0 ? "hoy" : "mañana",
          url: "./?tab=checklist-pagos",
        });
      }
    }
    for (const c of contratos || []) {
      if (c.estado === "Cancelado" || c.estado === "Finalizado") continue;
      const d = diasHastaDiaMes(c.diaPago);
      if (d === 0 || d === 1) {
        items.push({
          id: `ct-${c.id}`,
          tipo: "pago",
          titulo: `Contrato: ${c.nombre || c.servicio || "Servicio"}`,
          cuando: d === 0 ? "hoy" : "mañana",
          url: "./?tab=checklist-pagos",
        });
      }
    }
    for (const s of seguros || []) {
      if (s.estado === "Cancelado" || s.estado === "Vencido") continue;
      const d = diasHastaDiaMes(s.diaPago);
      if (d === 0 || d === 1) {
        items.push({
          id: `sg-${s.id}`,
          tipo: "pago",
          titulo: `Seguro: ${s.nombre || s.aseguradora || "Póliza"}`,
          cuando: d === 0 ? "hoy" : "mañana",
          url: "./?tab=checklist-pagos",
        });
      }
    }
  }

  if (superActivo) {
    for (const ev of eventos || []) {
      if (ev.tipo !== "Compra en supermercado" || ev.estado === "Cancelado" || ev.estado === "Completado") {
        continue;
      }
      if (ev.fecha === hoyStr || ev.fecha === mananaStr) {
        items.push({
          id: `sup-${ev.id}`,
          tipo: "supermercado",
          titulo: ev.titulo || "Compra en supermercado",
          cuando: ev.fecha === hoyStr ? "hoy" : "mañana",
          url: "./?tab=calendario",
        });
      }
    }
  }

  return items.slice(0, 25);
}

export async function sincronizarRecordatoriosPush(params) {
  if (!auth.currentUser) return null;
  const config = params?.config || {};
  const items = construirResumenRecordatoriosPush(params);
  const headers = await getAuthHeaders();
  const res = await fetch(buildApiUrl("/api/push/sync-reminders"), {
    method: "POST",
    headers,
    body: JSON.stringify({
      activo: config.activo !== false,
      hora: typeof config.hora === "string" ? config.hora : "09:00",
      timezoneOffsetMin: new Date().getTimezoneOffset(),
      pagos: config.pagos !== false,
      supermercado: config.supermercado !== false,
      items,
    }),
  });
  if (!res.ok) return null;
  return await res.json().catch(() => null);
}
