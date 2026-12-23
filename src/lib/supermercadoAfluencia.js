// Recomendador de días y horarios para ir al supermercado.
// Combina patrones habituales de afluencia (incluidos días de quincena)
// con los reportes reales que el propio usuario registra en cada visita.

export const DIAS_SEMANA_NOMBRE = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
];

export const DIAS_SEMANA_CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export const SUPERMERCADOS_SUGERIDOS_DEFAULT = [
  "Supermercados Bravo",
  "Supermercados Nacional",
  "La Sirena",
  "Jumbo",
  "PriceSmart",
];

export function normalizarNombreSuper(nombre) {
  return String(nombre || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\bsupermercados?\b/g, "")
    .trim();
}

export function detectarSupermercados(entidades = []) {
  const encontrados = [];
  const vistos = new Set();
  for (const e of entidades || []) {
    const tipo = String(e.type || "");
    const nombre = String(e.name || "").trim();
    if (!nombre) continue;
    const esSuper =
      /super|mercado|hiper/i.test(tipo) ||
      /bravo|sirena|nacional|jumbo|ol[eé]|price\s*smart|carrefour|plaza\s*lama|aprezio/i.test(nombre);
    if (!esSuper) continue;
    const key = normalizarNombreSuper(nombre) || nombre.toLowerCase();
    if (vistos.has(key)) continue;
    vistos.add(key);
    encontrados.push({ id: e.docId || e.id || null, nombre, esBravo: /bravo/i.test(nombre) });
  }
  encontrados.sort((a, b) => {
    if (a.esBravo !== b.esBravo) return a.esBravo ? -1 : 1;
    return a.nombre.localeCompare(b.nombre);
  });
  return encontrados;
}

export function hoyLocalStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function horaActualStr() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function parseHoraMinutos(horaStr) {
  if (!horaStr || !String(horaStr).includes(":")) return null;
  const [hh, mm] = String(horaStr).split(":").map((n) => parseInt(n, 10));
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  return hh * 60 + mm;
}

export function obtenerBloqueHorario(horaStr) {
  const mins = parseHoraMinutos(horaStr);
  if (mins == null) return { id: "manana", label: "Mañana" };
  if (mins < 8 * 60) return { id: "apertura", label: "Apertura (antes de 8:00 AM)" };
  if (mins < 11 * 60) return { id: "manana", label: "Mañana (8:00–11:00 AM)" };
  if (mins < 14 * 60 + 15) return { id: "mediodia", label: "Mediodía (11:00 AM–2:15 PM)" };
  if (mins < 17 * 60) return { id: "tarde_baja", label: "Media tarde (2:15–5:00 PM)" };
  if (mins < 20 * 60) return { id: "tarde_pico", label: "Tarde pico (5:00–8:00 PM)" };
  return { id: "noche", label: "Noche (después de 8:00 PM)" };
}

export function formatearHora12(horaStr) {
  const mins = parseHoraMinutos(horaStr);
  if (mins == null) return horaStr || "";
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

export function diaSemanaDeFecha(fechaStr) {
  if (!fechaStr) return null;
  const d = new Date(`${fechaStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.getDay(); // 0 = Domingo ... 6 = Sábado
}

export function esCercaDeQuincena(fechaStr, diasCobro = [15, 30]) {
  if (!fechaStr) return false;
  const d = new Date(`${fechaStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return false;
  const diaMes = d.getDate();
  const ultimoDia = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const targets = (Array.isArray(diasCobro) && diasCobro.length > 0 ? diasCobro : [15, 30]).map((n) =>
    Math.min(Number(n) || 15, ultimoDia)
  );
  return targets.some((t) => diaMes === t || diaMes === t + 1 || (t === ultimoDia && diaMes === 1));
}

function scoreBaseDia(diaSemana) {
  // 0 Dom, 1 Lun, 2 Mar, 3 Mié, 4 Jue, 5 Vie, 6 Sáb
  const mapa = {
    0: 44, // Domingo (alto en mañana/mediodía)
    1: 24, // Lunes
    2: 14, // Martes (más tranquilo)
    3: 16, // Miércoles (tranquilo)
    4: 26, // Jueves
    5: 46, // Viernes
    6: 54, // Sábado (más lleno)
  };
  return mapa[diaSemana] ?? 26;
}

function scoreBaseHora(bloqueId, diaSemana) {
  if (bloqueId === "apertura") return 6;
  if (bloqueId === "manana") return diaSemana === 6 || diaSemana === 0 ? 28 : 8;
  if (bloqueId === "mediodia") return 40; // Hora pico de almuerzo y parqueo lleno
  if (bloqueId === "tarde_baja") return diaSemana === 5 || diaSemana === 6 ? 24 : 8;
  if (bloqueId === "tarde_pico") return diaSemana === 5 ? 42 : 30;
  if (bloqueId === "noche") return diaSemana === 5 || diaSemana === 6 ? 20 : 10;
  return 15;
}

function valorNivelReporte(rep) {
  if (rep.nivel === "lleno") return 86;
  if (rep.nivel === "moderado") return 52;
  return 20;
}

export function evaluarMomentoCompra({
  supermercadoNombre = "",
  fecha,
  hora,
  reportes = [],
  diasCobro = [15, 30],
}) {
  const diaSemana = diaSemanaDeFecha(fecha);
  const bloque = obtenerBloqueHorario(hora);
  const nombreNorm = normalizarNombreSuper(supermercadoNombre);
  const razones = [];

  if (diaSemana == null) {
    return {
      nivel: "moderado",
      etiqueta: "Elige una fecha",
      tiempoEstimado: "",
      score: 50,
      razones: [],
      basadoEnReportes: false,
      bloque,
      diaSemana: null,
    };
  }

  let score = scoreBaseDia(diaSemana) + scoreBaseHora(bloque.id, diaSemana);

  // Ajuste específico de quincena
  if (esCercaDeQuincena(fecha, diasCobro)) {
    score += 20;
    razones.push("Cae en quincena o día siguiente: suele haber más fila y parqueo más lleno.");
  }

  // Explicaciones habituales según día y hora
  if (diaSemana === 2 || diaSemana === 3) {
    razones.push(`${DIAS_SEMANA_NOMBRE[diaSemana]} suele ser de los días más fluidos para comprar.`);
  } else if (diaSemana === 5) {
    razones.push("Los viernes suelen concentrar más gente desde el mediodía hasta la noche.");
  } else if (diaSemana === 6 || diaSemana === 0) {
    razones.push("Fin de semana: mayor concurrencia familiar y espera más larga en cajas.");
  }

  if (bloque.id === "mediodia") {
    razones.push(`Franja de almuerzo (${formatearHora12(hora)}): normalmente el parqueo se llena y toma más tiempo.`);
  } else if (bloque.id === "tarde_pico") {
    razones.push("Hora de salida laboral (5:00–8:00 PM): mayor congestión en entrada y cajas.");
  } else if (bloque.id === "manana" && diaSemana !== 6 && diaSemana !== 0) {
    razones.push("Por la mañana entre semana suele haber buen parqueo y pasillos despejados.");
  } else if (bloque.id === "tarde_baja" && diaSemana !== 5 && diaSemana !== 6) {
    razones.push("A media tarde (2:15–5:00 PM) suele bajar bastante el flujo.");
  } else if (bloque.id === "noche" && diaSemana !== 5 && diaSemana !== 6) {
    razones.push("En la noche entre semana suele haber menos espera.");
  }

  // Incorporar reportes reales del usuario para ese supermercado
  const reportesDelSuper = (reportes || []).filter((r) => {
    if (!nombreNorm) return true;
    const rn = normalizarNombreSuper(r.supermercadoNombre);
    return rn && (rn === nombreNorm || rn.includes(nombreNorm) || nombreNorm.includes(rn));
  });

  const exactos = reportesDelSuper.filter(
    (r) => r.diaSemana === diaSemana && r.bloqueHorario === bloque.id
  );
  const mismoDia = reportesDelSuper.filter(
    (r) => r.diaSemana === diaSemana && r.bloqueHorario !== bloque.id
  );
  const mismoBloque = reportesDelSuper.filter(
    (r) => r.diaSemana !== diaSemana && r.bloqueHorario === bloque.id
  );

  let basadoEnReportes = false;
  if (exactos.length > 0) {
    const prom = exactos.reduce((s, r) => s + valorNivelReporte(r), 0) / exactos.length;
    score = Math.round(score * 0.25 + prom * 0.75);
    basadoEnReportes = true;
    const ultimo = exactos[0];
    const descNivel =
      ultimo.nivel === "lleno"
        ? "repleto"
        : ultimo.nivel === "moderado"
        ? "moderado"
        : "tranquilo";
    const descParqueo =
      ultimo.parqueo === "lleno"
        ? " y con parqueo lleno"
        : ultimo.parqueo === "pocos"
        ? " y pocos espacios de parqueo"
        : ultimo.parqueo === "libre"
        ? " y buen parqueo"
        : "";
    razones.unshift(
      `Según tu reporte en ${ultimo.supermercadoNombre || "este supermercado"} (${DIAS_SEMANA_NOMBRE[ultimo.diaSemana]} ${formatearHora12(ultimo.hora)}): estuvo ${descNivel}${descParqueo}.`
    );
  } else if (mismoBloque.length > 0 || mismoDia.length > 0) {
    const refs = [...mismoBloque, ...mismoDia];
    const prom = refs.reduce((s, r) => s + valorNivelReporte(r), 0) / refs.length;
    score = Math.round(score * 0.65 + prom * 0.35);
    basadoEnReportes = true;
    const llenoCount = refs.filter((r) => r.nivel === "lleno").length;
    if (llenoCount > 0) {
      razones.unshift(
        `Tienes ${llenoCount} reporte(s) reciente(s) con alta congestión en un día u horario similar.`
      );
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  let nivel = "optimo";
  let etiqueta = "Conviene ir";
  let tiempoEstimado = "Compra fluida (~25–35 min)";
  if (score >= 65) {
    nivel = "evitar";
    etiqueta = "No conviene (muy lleno)";
    tiempoEstimado = "Puede tomar más tiempo (~60–85 min)";
  } else if (score >= 40) {
    nivel = "moderado";
    etiqueta = "Moderado";
    tiempoEstimado = "Tiempo normal (~40–55 min)";
  }

  return {
    nivel,
    etiqueta,
    tiempoEstimado,
    score,
    razones: razones.slice(0, 3),
    basadoEnReportes,
    bloque,
    diaSemana,
  };
}

export function sugerirProximosDias({
  supermercadoNombre = "",
  reportes = [],
  diasCobro = [15, 30],
  cantidadDias = 7,
}) {
  const horasCandidatas = ["08:30", "10:00", "15:00", "16:00", "20:15"];
  const hoy = new Date();
  hoy.setHours(12, 0, 0, 0);

  const resultados = [];
  for (let i = 0; i < cantidadDias; i++) {
    const d = new Date(hoy);
    d.setDate(hoy.getDate() + i);
    const fechaStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    let mejor = null;
    for (const h of horasCandidatas) {
      const ev = evaluarMomentoCompra({
        supermercadoNombre,
        fecha: fechaStr,
        hora: h,
        reportes,
        diasCobro,
      });
      if (!mejor || ev.score < mejor.eval.score) {
        mejor = { hora: h, eval: ev };
      }
    }
    resultados.push({
      fecha: fechaStr,
      esHoy: i === 0,
      esManana: i === 1,
      diaNumero: d.getDate(),
      diaCorto: DIAS_SEMANA_CORTO[d.getDay()],
      diaNombre: DIAS_SEMANA_NOMBRE[d.getDay()],
      mejorHora: mejor.hora,
      evaluacion: mejor.eval,
    });
  }

  // Marcar los 2 mejores días (excluyendo los "evitar") como recomendados
  const ordenados = [...resultados]
    .filter((r) => r.evaluacion.nivel !== "evitar")
    .sort((a, b) => a.evaluacion.score - b.evaluacion.score)
    .slice(0, 2)
    .map((r) => r.fecha);
  const topSet = new Set(ordenados);

  return resultados.map((r) => ({ ...r, recomendado: topSet.has(r.fecha) }));
}
