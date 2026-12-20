// Helper para leer la Lista de Deseos desde Google Sheets API v4 (OAuth) o export CSV público.
import { parsearListaDeseosFilas, parsearListaDeseosCSV, TARIFA_FIGIBOX_DEFAULT } from "./listaDeseos";

function buildApiUrl(path) {
  const base = (import.meta?.env?.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
  return base ? `${base}${path}` : path;
}

export const STORAGE_KEY_DESEOS_SHEET = "smart-finance-deseos-sheet-config-v1";

export function cargarConfigSheetDeseos() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DESEOS_SHEET);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.spreadsheetId === "string" && parsed.spreadsheetId.trim()) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function guardarConfigSheetDeseos(config) {
  try {
    if (!config) {
      localStorage.removeItem(STORAGE_KEY_DESEOS_SHEET);
    } else {
      localStorage.setItem(STORAGE_KEY_DESEOS_SHEET, JSON.stringify(config));
    }
  } catch {}
}

export function extraerGoogleSheetInfo(input) {
  const txt = String(input || "").trim();
  if (!txt) return null;

  const urlMatch = txt.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch) {
    const gidMatch = txt.match(/[?&#]gid=([0-9]+)/);
    return {
      spreadsheetId: urlMatch[1],
      gid: gidMatch ? gidMatch[1] : null,
      url: txt,
    };
  }

  // Si el usuario pega directamente el ID del archivo
  if (/^[a-zA-Z0-9-_]{20,}$/.test(txt)) {
    return {
      spreadsheetId: txt,
      gid: null,
      url: `https://docs.google.com/spreadsheets/d/${txt}/edit`,
    };
  }

  return null;
}

export async function fetchDeseosFromGoogleSheet({ spreadsheetId, gid = null, accessToken }) {
  if (!spreadsheetId) {
    throw new Error("Enlace o ID de Google Sheets inválido.");
  }
  if (!accessToken) {
    const err = new Error("Se requiere permiso de Google Sheets para leer la hoja.");
    err.code = "SHEETS_AUTH_REQUIRED";
    throw err;
  }

  const headers = { Authorization: `Bearer ${accessToken}` };

  // 1. Obtener título del archivo y nombre de la pestaña correspondiente (por gid si existe)
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets(properties(sheetId,title))`;
  const metaRes = await fetch(metaUrl, { headers });

  if (metaRes.status === 401) {
    const err = new Error("Tu sesión de Google Sheets venció. Vuelve a conectar para sincronizar.");
    err.code = "SHEETS_AUTH_EXPIRED";
    throw err;
  }
  if (metaRes.status === 403) {
    throw new Error(
      "No tienes permiso para leer este archivo de Google Sheets. Verifica que esté compartido con tu cuenta de Google."
    );
  }
  if (metaRes.status === 404) {
    throw new Error("No se encontró ese archivo de Google Sheets. Revisa que el enlace sea correcto.");
  }
  if (!metaRes.ok) {
    throw new Error(`No se pudo consultar Google Sheets (error ${metaRes.status}).`);
  }

  const meta = await metaRes.json();
  const sheets = Array.isArray(meta?.sheets) ? meta.sheets : [];
  if (sheets.length === 0) {
    throw new Error("El archivo de Google Sheets no contiene pestañas visibles.");
  }

  let targetSheet = sheets[0];
  if (gid != null && String(gid).trim() !== "") {
    const found = sheets.find((s) => String(s?.properties?.sheetId) === String(gid).trim());
    if (found) targetSheet = found;
  }
  const sheetTitle = targetSheet?.properties?.title || "Hoja 1";

  // 2. Leer valores de la pestaña
  const safeRange = `${sheetTitle.replace(/'/g, "''")}`;
  const rangeParam = encodeURIComponent(`'${safeRange}'!A1:Z500`);
  const valuesUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${rangeParam}`;
  const valRes = await fetch(valuesUrl, { headers });

  if (valRes.status === 401) {
    const err = new Error("Tu sesión de Google Sheets venció. Vuelve a conectar para sincronizar.");
    err.code = "SHEETS_AUTH_EXPIRED";
    throw err;
  }
  if (!valRes.ok) {
    throw new Error(`No se pudieron leer las filas de "${sheetTitle}" (error ${valRes.status}).`);
  }

  const data = await valRes.json();
  const rows = Array.isArray(data?.values) ? data.values : [];
  const items = parsearListaDeseosFilas(rows);

  return {
    titulo: meta?.properties?.title || "Lista de deseos",
    hoja: sheetTitle,
    items,
  };
}

// Intento automático silencioso para hojas compartidas como "Cualquier persona con el enlace (lector)"
export async function fetchDeseosPublicoCSV({ spreadsheetId, gid = null }) {
  if (!spreadsheetId) {
    throw new Error("Enlace o ID de Google Sheets inválido.");
  }
  const params = new URLSearchParams({ spreadsheetId });
  if (gid != null && String(gid).trim() !== "") {
    params.set("gid", String(gid).trim());
  }
  const res = await fetch(buildApiUrl(`/api/deseos/google-sheet-csv?${params.toString()}`), {
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok || typeof data.csv !== "string") {
    const err = new Error(data?.error || "No se pudo leer la hoja pública.");
    err.code = data?.code || (res.status === 403 ? "SHEET_PRIVATE" : "SHEET_CSV_ERROR");
    throw err;
  }
  const items = parsearListaDeseosCSV(data.csv);
  return {
    titulo: "",
    hoja: "",
    items,
  };
}

// Upsert compartido entre App.jsx (al abrir la app) y ListaDeseos.jsx (manual/CSV)
export async function sincronizarItemsListaDeseos({
  parsed = [],
  listaActual = [],
  soloSiCambio = true,
  updateDeseoFn,
  importarDeseosBatchFn,
}) {
  let actualizados = 0;
  const nuevos = [];
  for (const item of parsed) {
    const nombreNorm = (item.producto || "").trim().toLowerCase();
    const idNorm = item.idOriginal != null ? String(item.idOriginal).trim() : "";
    const existente = (listaActual || []).find(
      (d) =>
        (idNorm && String(d.idOriginal || "").trim() === idNorm) ||
        (nombreNorm && (d.producto || "").trim().toLowerCase() === nombreNorm)
    );
    if (existente) {
      const patch = {
        producto: item.producto,
        precioOfertaUSD: item.precioOfertaUSD,
        precioListaUSD: item.precioListaUSD,
        enlace: item.enlace || existente.enlace || "",
        pesoLb: item.pesoLb,
        tarifaFigiBox: item.tarifaFigiBox,
        envioEstimadoUSD: item.envioEstimadoUSD,
        costoTotalUSD: item.costoTotalUSD,
      };
      if (item.imagenUrl) patch.imagenUrl = item.imagenUrl;

      const cambio =
        !soloSiCambio ||
        (existente.producto || "") !== patch.producto ||
        Number(existente.precioOfertaUSD ?? 0) !== Number(patch.precioOfertaUSD ?? 0) ||
        (existente.precioListaUSD ?? null) !== (patch.precioListaUSD ?? null) ||
        (existente.enlace || "") !== patch.enlace ||
        Number(existente.pesoLb ?? 0) !== Number(patch.pesoLb ?? 0) ||
        Number(existente.tarifaFigiBox ?? TARIFA_FIGIBOX_DEFAULT) !== Number(patch.tarifaFigiBox ?? TARIFA_FIGIBOX_DEFAULT) ||
        Number(existente.envioEstimadoUSD ?? 0) !== Number(patch.envioEstimadoUSD ?? 0) ||
        Number(existente.costoTotalUSD ?? 0) !== Number(patch.costoTotalUSD ?? 0) ||
        (patch.imagenUrl && (existente.imagenUrl || "") !== patch.imagenUrl);

      if (cambio) {
        await updateDeseoFn(existente.id, patch);
        actualizados++;
      }
    } else {
      nuevos.push(item);
    }
  }
  if (nuevos.length > 0) {
    await importarDeseosBatchFn(nuevos);
  }
  return { actualizados, nuevos: nuevos.length };
}

