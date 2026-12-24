import { auth } from "../firebase";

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
  const res = await fetch(buildApiUrl("/api/push/public-key"));
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.publicKey) {
    throw new Error(data?.error || "No se pudo obtener la clave pública de notificaciones.");
  }
  return data; // { publicKey, ephemeralKeys }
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
    return { subscribedCount: 0, ephemeralKeys: false };
  }
  const headers = await getAuthHeaders();
  const res = await fetch(buildApiUrl("/api/push/status"), { headers });
  if (!res.ok) return { subscribedCount: 0, ephemeralKeys: false };
  return await res.json();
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
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || "No se pudo registrar el dispositivo en el servidor.");
  }
  return data;
}

export async function activarNotificacionesPush() {
  const env = detectarEntornoPush();
  if (!env.isSupported) {
    if (env.isIOS && !env.isStandalone) {
      throw new Error("En iPhone primero agrega la app a tu pantalla de inicio y ábrela desde ese ícono.");
    }
    throw new Error("Este navegador no admite notificaciones push.");
  }

  // En iOS Safari el permiso debe solicitarse directamente desde el toque del usuario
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

  const [{ publicKey, ephemeralKeys }, reg] = await Promise.all([
    obtenerClavePublicaPush(),
    navigator.serviceWorker.ready,
  ]);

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
  const res = await fetch(buildApiUrl("/api/push/test"), {
    method: "POST",
    headers,
    body: JSON.stringify(endpoint ? { endpoint } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || "No se pudo enviar la notificación de prueba.");
  }
  return data;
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
}) {
  const items = [];
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const hoyStr = fechaLocalStr(hoy);
  const manana = new Date(hoy);
  manana.setDate(manana.getDate() + 1);
  const mananaStr = fechaLocalStr(manana);

  const pagosActivos = config?.pagos !== false;
  const superActivo = config?.supermercado !== false;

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
