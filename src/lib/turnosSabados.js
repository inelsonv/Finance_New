// Datos y utilidades para los turnos de sábados importados desde la hoja
// "Distribución Sábados" (InelsonV + coincidencia con JoanU).

export const STORAGE_KEY_TURNOS_SABADOS = "smart-finance-turnos-sabados-csv";

export const NOMBRES_EQUIPO_SABADOS = ["AndyM", "KarenG", "RamiroF", "EnriqueU", "InelsonV", "JoanU"];

// Respaldo inicial exacto del archivo adjuntado por el usuario (2026-12-12 a 2028-02-26).
export const CSV_TURNOS_SABADOS_DEFAULT = `Sabados libres,AndyM,KarenG,RamiroF,EnriqueU,InelsonV,JoanU,Coincide con Joan
2026-12-12 sá.,En oficina,Libre,En oficina,Libre,En oficina,Libre,No
2026-12-19 sá.,Libre,Libre,Libre,En oficina,En oficina,En oficina,Si
2026-12-26 sá.,Libre,Libre,Libre,Libre,Libre,Libre,No
2027-01-02 sá.,Libre,Libre,Libre,Libre,Libre,Libre,No
2027-01-09 sá.,Libre,En oficina,En oficina,En oficina,Libre,Libre,No
2027-01-16 sá.,En oficina,En oficina,Libre,Libre,Libre,En oficina,No
2027-01-23 sá.,En oficina,Libre,Libre,Libre,En oficina,En oficina,Si
2027-01-30 sá.,Libre,Libre,En oficina,En oficina,En oficina,Libre,No
2027-02-06 sá.,Libre,En oficina,Libre,En oficina,Libre,En oficina,No
2027-02-13 sá.,En oficina,En oficina,En oficina,Libre,Libre,Libre,No
2027-02-20 sá.,Libre,Libre,En oficina,Libre,En oficina,En oficina,Si
2027-02-27 sá.,Libre,En oficina,Libre,En oficina,En oficina,Libre,No
2027-03-06 sá.,En oficina,Libre,En oficina,En oficina,Libre,Libre,No
2027-03-13 sá.,En oficina,Libre,En oficina,Libre,Libre,En oficina,No
2027-03-20 sá.,Libre,En oficina,Libre,Libre,En oficina,En oficina,Si
2027-03-27 sá.,En oficina,En oficina,Libre,En oficina,Libre,Libre,No
2027-04-03 sá.,Libre,Libre,En oficina,En oficina,Libre,En oficina,No
2027-04-10 sá.,Libre,En oficina,En oficina,Libre,En oficina,Libre,No
2027-04-17 sá.,En oficina,En oficina,Libre,Libre,En oficina,Libre,No
2027-04-24 sá.,En oficina,Libre,Libre,En oficina,Libre,En oficina,No
2027-05-01 sá.,Libre,En oficina,En oficina,Libre,Libre,En oficina,No
2027-05-08 sá.,En oficina,Libre,Libre,En oficina,En oficina,Libre,No
2027-05-15 sá.,En oficina,En oficina,En oficina,Libre,Libre,Libre,No
2027-05-22 sá.,Libre,Libre,Libre,En oficina,En oficina,En oficina,Si
2027-05-29 sá.,Libre,En oficina,En oficina,En oficina,Libre,Libre,No
2027-06-05 sá.,En oficina,En oficina,Libre,Libre,Libre,En oficina,No
2027-06-12 sá.,En oficina,Libre,Libre,Libre,En oficina,En oficina,Si
2027-06-19 sá.,Libre,Libre,En oficina,En oficina,En oficina,Libre,No
2027-06-26 sá.,Libre,En oficina,Libre,En oficina,Libre,En oficina,No
2027-07-03 sá.,En oficina,En oficina,En oficina,Libre,Libre,Libre,No
2027-07-10 sá.,Libre,Libre,En oficina,Libre,En oficina,En oficina,Si
2027-07-17 sá.,Libre,En oficina,Libre,En oficina,En oficina,Libre,No
2027-07-24 sá.,En oficina,Libre,En oficina,En oficina,Libre,Libre,No
2027-07-31 sá.,En oficina,Libre,En oficina,Libre,Libre,En oficina,No
2027-08-07 sá.,Libre,En oficina,Libre,Libre,En oficina,En oficina,Si
2027-08-14 sá.,En oficina,En oficina,Libre,En oficina,Libre,Libre,No
2027-08-21 sá.,Libre,Libre,En oficina,En oficina,Libre,En oficina,No
2027-08-28 sá.,Libre,En oficina,En oficina,Libre,En oficina,Libre,No
2027-09-04 sá.,En oficina,En oficina,Libre,Libre,En oficina,Libre,No
2027-09-11 sá.,En oficina,Libre,Libre,En oficina,Libre,En oficina,No
2027-09-18 sá.,Libre,En oficina,En oficina,Libre,Libre,En oficina,No
2027-09-25 sá.,En oficina,Libre,Libre,En oficina,En oficina,Libre,No
2027-10-02 sá.,En oficina,En oficina,En oficina,Libre,Libre,Libre,No
2027-10-09 sá.,Libre,Libre,Libre,En oficina,En oficina,En oficina,Si
2027-10-16 sá.,Libre,En oficina,En oficina,En oficina,Libre,Libre,No
2027-10-23 sá.,En oficina,En oficina,Libre,Libre,Libre,En oficina,No
2027-10-30 sá.,En oficina,Libre,Libre,Libre,En oficina,En oficina,Si
2027-11-06 sá.,Libre,Libre,En oficina,En oficina,En oficina,Libre,No
2027-11-13 sá.,En oficina,Libre,En oficina,Libre,Libre,En oficina,No
2027-11-20 sá.,En oficina,En oficina,En oficina,Libre,Libre,Libre,No
2027-11-27 sá.,Libre,Libre,En oficina,Libre,En oficina,En oficina,Si
2027-12-04 sá.,Libre,En oficina,Libre,En oficina,En oficina,Libre,No
2027-12-11 sá.,En oficina,Libre,En oficina,En oficina,Libre,Libre,No
2027-12-18 sá.,En oficina,Libre,En oficina,Libre,Libre,En oficina,No
2027-12-25 sá.,Libre,Libre,Libre,Libre,Libre,Libre,No
2028-01-01 sá.,Libre,Libre,Libre,Libre,Libre,Libre,No
2028-01-08 sá.,Libre,En oficina,Libre,Libre,En oficina,En oficina,Si
2028-01-15 sá.,En oficina,En oficina,Libre,En oficina,Libre,Libre,No
2028-01-22 sá.,Libre,Libre,En oficina,En oficina,Libre,En oficina,No
2028-01-29 sá.,Libre,En oficina,En oficina,Libre,En oficina,Libre,No
2028-02-05 sá.,En oficina,En oficina,Libre,Libre,En oficina,Libre,No
2028-02-12 sá.,En oficina,Libre,Libre,En oficina,Libre,En oficina,No
2028-02-19 sá.,Libre,En oficina,En oficina,Libre,Libre,En oficina,No
2028-02-26 sá.,En oficina,Libre,Libre,En oficina,En oficina,Libre,No`;

function normalizarTxt(val) {
  return String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function esEstadoEnOficina(val) {
  const n = normalizarTxt(val);
  return n.includes("oficina") || n === "si" || n === "trabajo" || n === "presencial";
}

function splitLine(line, delimiter) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parsearDistribucionSabadosCSV(csvText) {
  if (!csvText || typeof csvText !== "string") return [];
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const headerLine = lines[0];
  const delimiter = headerLine.includes("\t")
    ? "\t"
    : headerLine.split(";").length > headerLine.split(",").length
      ? ";"
      : ",";

  const headers = splitLine(headerLine, delimiter);
  const idxPersona = {};
  let idxCoincide = -1;

  headers.forEach((h, idx) => {
    const nh = normalizarTxt(h);
    if (nh.includes("coincide") && nh.includes("joan")) {
      idxCoincide = idx;
      return;
    }
    for (const nombre of NOMBRES_EQUIPO_SABADOS) {
      if (nh === normalizarTxt(nombre) || nh.includes(normalizarTxt(nombre))) {
        idxPersona[nombre] = idx;
      }
    }
  });

  const turnos = [];
  const vistos = new Set();

  for (let i = 1; i < lines.length; i++) {
    const cols = splitLine(lines[i], delimiter);
    const fechaRaw = cols[0] || "";
    const matchFecha = fechaRaw.match(/(\d{4}-\d{2}-\d{2})/);
    if (!matchFecha) continue;
    const fecha = matchFecha[1];
    if (vistos.has(fecha)) continue;
    vistos.add(fecha);

    const estadoPorPersona = {};
    for (const nombre of NOMBRES_EQUIPO_SABADOS) {
      const colIdx = idxPersona[nombre];
      estadoPorPersona[nombre] = colIdx != null && colIdx >= 0 ? cols[colIdx] || "Libre" : "";
    }

    const enOficinaInelson = esEstadoEnOficina(estadoPorPersona.InelsonV);
    const enOficinaJoan = esEstadoEnOficina(estadoPorPersona.JoanU);
    const coincideCol = idxCoincide >= 0 ? normalizarTxt(cols[idxCoincide]) === "si" : false;
    const coincideConJoan = Boolean((enOficinaInelson && enOficinaJoan) || coincideCol);

    const companerosEnOficina = NOMBRES_EQUIPO_SABADOS.filter(
      (nombre) => nombre !== "InelsonV" && esEstadoEnOficina(estadoPorPersona[nombre])
    );

    turnos.push({
      fecha,
      rawFecha: fechaRaw,
      ...estadoPorPersona,
      enOficinaInelson,
      enOficinaJoan,
      coincideConJoan,
      companerosEnOficina,
    });
  }

  return turnos.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

export function cargarTurnosSabadosCSV() {
  try {
    const guardado = localStorage.getItem(STORAGE_KEY_TURNOS_SABADOS);
    if (guardado && guardado.trim().length > 20) return guardado;
  } catch {}
  return CSV_TURNOS_SABADOS_DEFAULT;
}

export function guardarTurnosSabadosCSV(csvText) {
  const parsed = parsearDistribucionSabadosCSV(csvText);
  if (parsed.length === 0) {
    throw new Error("No se encontraron filas de sábados válidas en el archivo/texto.");
  }
  try {
    localStorage.setItem(STORAGE_KEY_TURNOS_SABADOS, csvText);
  } catch {}
  return parsed;
}

export function cargarTurnosSabados() {
  return parsearDistribucionSabadosCSV(cargarTurnosSabadosCSV());
}

export function obtenerMapaTurnosSabados(turnos = []) {
  const map = {};
  for (const t of turnos || []) {
    if (t?.fecha) map[t.fecha] = t;
  }
  return map;
}

export function resumirTurnosSabados(turnos = [], hoyStr = "") {
  const ref = hoyStr || new Date().toISOString().slice(0, 10);
  const enOficinaTodos = (turnos || []).filter((t) => t.enOficinaInelson);
  const enOficinaFuturos = enOficinaTodos.filter((t) => t.fecha >= ref);
  const libresTodos = (turnos || []).filter((t) => !t.enOficinaInelson);
  const libresFuturos = libresTodos.filter((t) => t.fecha >= ref);
  const coincidenTodos = enOficinaTodos.filter((t) => t.coincideConJoan);
  const coincidenFuturos = enOficinaFuturos.filter((t) => t.coincideConJoan);

  return {
    totalSabados: (turnos || []).length,
    totalEnOficina: enOficinaTodos.length,
    totalLibres: libresTodos.length,
    totalCoincidenJoan: coincidenTodos.length,
    enOficinaTodos,
    enOficinaFuturos,
    libresTodos,
    libresFuturos,
    coincidenTodos,
    coincidenFuturos,
    proximoOficina: enOficinaFuturos[0] || null,
    proximoLibre: libresFuturos[0] || null,
    proximaCoincidenciaJoan: coincidenFuturos[0] || null,
  };
}
