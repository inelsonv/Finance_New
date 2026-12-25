// Motor de trazado caminando (Pedestrian Dead Reckoning - PDR) para móviles.
// Usa el acelerómetro (detección de pasos) y el giroscopio/brújula (dirección)
// para dibujar en vivo el recorrido del usuario dentro del supermercado.

export const LONGITUD_PASO_METROS = 0.68;
const UMBRAL_PASO_MS2 = 1.25;
const VALLE_REINICIO_MS2 = 0.35;
const COOLDOWN_PASO_MS = 350;

function normalizarAngulo(deg) {
  let a = deg % 360;
  if (a < 0) a += 360;
  return a;
}

function ajustarA90Grados(deg) {
  const a = normalizarAngulo(deg);
  const cardinales = [0, 90, 180, 270, 360];
  for (const c of cardinales) {
    if (Math.abs(a - c) <= 22) {
      return c % 360;
    }
  }
  return a;
}

/**
 * Solicita permisos de sensores de movimiento y orientación (requerido en iOS Safari
 * dentro de un evento de toque directo del usuario).
 */
export async function solicitarPermisosSensores() {
  if (typeof window === "undefined") {
    return { ok: false, error: "Entorno sin sensores de movimiento." };
  }

  try {
    if (
      typeof DeviceMotionEvent !== "undefined" &&
      typeof DeviceMotionEvent.requestPermission === "function"
    ) {
      const resMotion = await DeviceMotionEvent.requestPermission();
      if (resMotion !== "granted") {
        return {
          ok: false,
          error:
            "Permiso de movimiento denegado. En iPhone, habilita Acceso a movimiento y orientación en Ajustes de Safari.",
        };
      }
    }

    if (
      typeof DeviceOrientationEvent !== "undefined" &&
      typeof DeviceOrientationEvent.requestPermission === "function"
    ) {
      const resOrient = await DeviceOrientationEvent.requestPermission();
      if (resOrient !== "granted") {
        return {
          ok: false,
          error:
            "Permiso de brújula/orientación denegado. Permite el acceso para trazar los giros de los pasillos.",
        };
      }
    }

    const soportaMotion = "DeviceMotionEvent" in window;
    const soportaOrient = "DeviceOrientationEvent" in window;
    if (!soportaMotion && !soportaOrient) {
      return {
        ok: true,
        soloManual: true,
        aviso:
          "Este navegador no reporta sensores de movimiento; puedes probar el trazado con los botones de paso manual.",
      };
    }

    return { ok: true, soloManual: false };
  } catch (err) {
    return {
      ok: false,
      error:
        err?.message ||
        "No se pudo activar el sensor de movimiento en este navegador.",
    };
  }
}

/**
 * Crea una sesión de rastreo PDR en tiempo real.
 * Emite actualizaciones de posición (mx, my en metros), rumbo, pasos y trazo.
 */
export function crearRastreadorCaminata({
  onUpdate,
  onSensorStatus,
  snap90 = true,
  longitudPaso = LONGITUD_PASO_METROS,
  posicionInicial = { mx: 0, my: 0 },
  trazoInicial = null,
}) {
  let activo = false;
  let usarSnap90 = Boolean(snap90);
  let mx = Number(posicionInicial?.mx) || 0;
  let my = Number(posicionInicial?.my) || 0;
  let pasos = 0;
  let distanciaM = 0;

  let trazo =
    Array.isArray(trazoInicial) && trazoInicial.length > 0
      ? trazoInicial.map((p) => ({ mx: Number(p.mx) || 0, my: Number(p.my) || 0 }))
      : [{ mx, my }];

  // Estado de orientación (suavizado circular)
  let rawHeadingActual = null;
  let headingBase = null;
  let headingOffsetExtra = 0; // Para ajustes manuales +/- 90°
  let headingSuavizado = 0;
  let sinAvg = 0;
  let cosAvg = 1;
  let recibioOrientacion = false;
  let recibioMovimiento = false;

  // Estado de detección de paso (acelerómetro)
  let gravedadEst = 9.81;
  let listoParaPico = true;
  let ultimoPasoMs = 0;

  // WakeLock para mantener pantalla encendida mientras camina
  let wakeLock = null;

  const calcularHeadingRelativo = () => {
    const base = headingBase ?? 0;
    const raw = rawHeadingActual ?? 0;
    const rel = normalizarAngulo(raw - base + headingOffsetExtra);
    return usarSnap90 ? ajustarA90Grados(rel) : Math.round(rel);
  };

  const emitir = () => {
    if (typeof onUpdate === "function") {
      onUpdate({
        mx: Math.round(mx * 100) / 100,
        my: Math.round(my * 100) / 100,
        pasos,
        distanciaM: Math.round(distanciaM * 10) / 10,
        headingDeg: calcularHeadingRelativo(),
        trazo: [...trazo],
        recibioSensores: recibioMovimiento || recibioOrientacion,
      });
    }
  };

  const avanzarPaso = (rumboOverride = null) => {
    const rumbo = rumboOverride != null ? normalizarAngulo(rumboOverride) : calcularHeadingRelativo();
    const rad = (rumbo * Math.PI) / 180;
    mx += Math.sin(rad) * longitudPaso;
    my -= Math.cos(rad) * longitudPaso;
    pasos += 1;
    distanciaM += longitudPaso;

    const ultimo = trazo[trazo.length - 1];
    if (!ultimo || Math.hypot(mx - ultimo.mx, my - ultimo.my) >= 0.45) {
      trazo.push({
        mx: Math.round(mx * 100) / 100,
        my: Math.round(my * 100) / 100,
      });
      if (trazo.length > 600) {
        trazo = trazo.slice(-600);
      }
    }
    emitir();
  };

  const handleOrientation = (e) => {
    if (!activo) return;
    let deg = null;
    if (typeof e.alpha === "number" && Number.isFinite(e.alpha)) {
      // Giroscopio relativo: menos sensible a estantes metálicos que la brújula magnética pura
      deg = normalizarAngulo(360 - e.alpha);
    } else if (typeof e.webkitCompassHeading === "number" && Number.isFinite(e.webkitCompassHeading)) {
      deg = normalizarAngulo(e.webkitCompassHeading);
    }
    if (deg == null) return;

    if (!recibioOrientacion) {
      recibioOrientacion = true;
      onSensorStatus && onSensorStatus({ orientacion: true, movimiento: recibioMovimiento });
    }

    const rad = (deg * Math.PI) / 180;
    if (headingBase == null) {
      headingBase = deg;
      sinAvg = Math.sin(rad);
      cosAvg = Math.cos(rad);
      rawHeadingActual = deg;
      headingSuavizado = deg;
    } else {
      sinAvg = sinAvg * 0.72 + Math.sin(rad) * 0.28;
      cosAvg = cosAvg * 0.72 + Math.cos(rad) * 0.28;
      headingSuavizado = normalizarAngulo((Math.atan2(sinAvg, cosAvg) * 180) / Math.PI);
      rawHeadingActual = headingSuavizado;
    }
    emitir();
  };

  const handleMotion = (e) => {
    if (!activo) return;
    const accG = e.accelerationIncludingGravity;
    const accLin = e.acceleration;

    let dyn = null;
    if (
      accG &&
      typeof accG.x === "number" &&
      typeof accG.y === "number" &&
      typeof accG.z === "number"
    ) {
      const mag = Math.hypot(accG.x, accG.y, accG.z);
      gravedadEst = gravedadEst * 0.9 + mag * 0.1;
      dyn = Math.abs(mag - gravedadEst);
    } else if (
      accLin &&
      typeof accLin.x === "number" &&
      typeof accLin.y === "number" &&
      typeof accLin.z === "number"
    ) {
      dyn = Math.hypot(accLin.x, accLin.y, accLin.z);
    }

    if (dyn == null || !Number.isFinite(dyn)) return;

    if (!recibioMovimiento) {
      recibioMovimiento = true;
      onSensorStatus && onSensorStatus({ orientacion: recibioOrientacion, movimiento: true });
    }

    const now = Date.now();
    if (!listoParaPico && dyn < VALLE_REINICIO_MS2) {
      listoParaPico = true;
    }

    if (listoParaPico && dyn >= UMBRAL_PASO_MS2 && now - ultimoPasoMs >= COOLDOWN_PASO_MS) {
      listoParaPico = false;
      ultimoPasoMs = now;
      avanzarPaso();
    }
  };

  const iniciar = async () => {
    if (activo) return;
    activo = true;
    window.addEventListener("deviceorientation", handleOrientation, true);
    window.addEventListener("devicemotion", handleMotion, true);
    try {
      if (navigator.wakeLock?.request) {
        wakeLock = await navigator.wakeLock.request("screen");
      }
    } catch {}
    emitir();
  };

  const detener = () => {
    if (!activo) return;
    activo = false;
    window.removeEventListener("deviceorientation", handleOrientation, true);
    window.removeEventListener("devicemotion", handleMotion, true);
    try {
      wakeLock?.release?.();
    } catch {}
    wakeLock = null;
  };

  const recentrarRumbo = () => {
    if (rawHeadingActual != null) {
      headingBase = rawHeadingActual;
    }
    headingOffsetExtra = 0;
    emitir();
  };

  const girarOffset = (deltaDeg) => {
    headingOffsetExtra = normalizarAngulo(headingOffsetExtra + deltaDeg);
    emitir();
  };

  const setSnap90 = (val) => {
    usarSnap90 = Boolean(val);
    emitir();
  };

  const reiniciarTrazo = () => {
    mx = 0;
    my = 0;
    pasos = 0;
    distanciaM = 0;
    trazo = [{ mx: 0, my: 0 }];
    recentrarRumbo();
    emitir();
  };

  return {
    iniciar,
    detener,
    avanzarPaso,
    recentrarRumbo,
    girarOffset,
    setSnap90,
    reiniciarTrazo,
    getEstado: () => ({
      mx: Math.round(mx * 100) / 100,
      my: Math.round(my * 100) / 100,
      pasos,
      distanciaM: Math.round(distanciaM * 10) / 10,
      headingDeg: calcularHeadingRelativo(),
      trazo: [...trazo],
    }),
  };
}
