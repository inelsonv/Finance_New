/**
 * Utilidades seguras para validar, normalizar y mostrar URLs externas de pago.
 * Solo permite esquemas http: y https:, bloqueando javascript:, data:, vbscript:, etc.
 */

export function normalizarUrlExterna(raw) {
  if (raw == null) return "";
  const texto = String(raw).trim();
  if (!texto) return "";

  // Bloquear explícitamente esquemas peligrosos o espacios de control
  if (/[\u0000-\u001F\u007F]/.test(texto)) return "";
  if (/^(javascript|data|vbscript|file|blob):/i.test(texto)) return "";

  const tieneEsquema = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(texto);
  const candidato = tieneEsquema ? texto : `https://${texto}`;

  try {
    const parsed = new URL(candidato);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "";
    }
    const host = parsed.hostname || "";
    if (!host || !host.includes(".") || host.startsWith(".") || host.endsWith(".")) {
      return "";
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

export function esUrlExternaValidaOpcional(raw) {
  if (raw == null) return true;
  const texto = String(raw).trim();
  if (!texto) return true;
  return Boolean(normalizarUrlExterna(texto));
}

export function etiquetaDominioUrl(raw) {
  const safe = normalizarUrlExterna(raw);
  if (!safe) return "";
  try {
    const parsed = new URL(safe);
    return parsed.hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}
