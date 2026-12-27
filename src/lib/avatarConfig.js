// Configuración, paletas y persistencia local/nube para el avatar personalizable del usuario

export const AVATAR_STORAGE_KEY = "smart-finance-user-avatar-v1";
export const AVATAR_UPDATED_EVENT = "smart-finance:avatar-updated";

export const SKIN_TONES = [
  { id: "porcelana", label: "Claro", fill: "#F9D8C0", shadow: "#E6B898", blush: "#F2A09B" },
  { id: "durazno", label: "Cálido claro", fill: "#F0C39E", shadow: "#D8A177", blush: "#E58D84" },
  { id: "trigueno", label: "Trigueño", fill: "#DDA477", shadow: "#C08355", blush: "#D2796E" },
  { id: "canela", label: "Canela", fill: "#C18356", shadow: "#9F633A", blush: "#B86359" },
  { id: "caramelo", label: "Caramelo", fill: "#9B623C", shadow: "#7A4726", blush: "#94493E" },
  { id: "ebano", label: "Oscuro", fill: "#6D4127", shadow: "#502C18", blush: "#6D332B" },
];

export const HAIR_STYLES = [
  { id: "corto", label: "Corto" },
  { id: "fade", label: "Fade" },
  { id: "ondulado", label: "Ondulado" },
  { id: "rizado", label: "Rizado" },
  { id: "afro", label: "Afro" },
  { id: "largo", label: "Largo" },
  { id: "bob", label: "Bob" },
  { id: "mono", label: "Moño alto" },
  { id: "coleta", label: "Coleta" },
  { id: "rapado", label: "Rapado" },
];

export const HAIR_COLORS = [
  { id: "negro", label: "Negro", fill: "#1F2024", highlight: "#373942" },
  { id: "castanoOscuro", label: "Castaño oscuro", fill: "#3B2820", highlight: "#583D32" },
  { id: "castano", label: "Castaño", fill: "#69442D", highlight: "#875C41" },
  { id: "miel", label: "Rubio miel", fill: "#C8964B", highlight: "#DFB26B" },
  { id: "cobrizo", label: "Cobrizo", fill: "#9E4627", highlight: "#C05D3A" },
  { id: "plata", label: "Gris plata", fill: "#9AA2AE", highlight: "#BCC3CE" },
  { id: "borgona", label: "Borgoña", fill: "#6B2239", highlight: "#8B3350" },
  { id: "petroleo", label: "Azul oscuro", fill: "#1F3C54", highlight: "#315A7A" },
];

export const EYE_STYLES = [
  { id: "natural", label: "Clásicos" },
  { id: "grandes", label: "Expresivos" },
  { id: "almendra", label: "Almendrados" },
  { id: "alegres", label: "Sonrientes" },
  { id: "relajados", label: "Relajados" },
  { id: "guino", label: "Guiño" },
];

export const EYE_COLORS = [
  { id: "cafe", label: "Café", fill: "#3D2618" },
  { id: "avellana", label: "Avellana", fill: "#7A5229" },
  { id: "verde", label: "Esmeralda", fill: "#1F7A54" },
  { id: "azul", label: "Azul", fill: "#2B6DA8" },
  { id: "gris", label: "Gris", fill: "#5B6675" },
  { id: "oscuro", label: "Obsidiana", fill: "#18191C" },
];

export const EYEBROW_STYLES = [
  { id: "natural", label: "Naturales" },
  { id: "arqueadas", label: "Arqueadas" },
  { id: "gruesas", label: "Definidas" },
  { id: "suaves", label: "Suaves" },
];

export const MOUTH_STYLES = [
  { id: "sonrisa", label: "Sonrisa" },
  { id: "alegre", label: "Alegre" },
  { id: "serena", label: "Serena" },
  { id: "confiada", label: "Confiada" },
  { id: "neutral", label: "Tranquila" },
  { id: "sorpresa", label: "Curiosa" },
];

export const BEARD_STYLES = [
  { id: "ninguna", label: "Sin barba" },
  { id: "sombra", label: "Barba corta" },
  { id: "completa", label: "Completa" },
  { id: "candado", label: "Candado" },
  { id: "bigote", label: "Bigote" },
];

export const GLASSES_STYLES = [
  { id: "ninguno", label: "Sin lentes" },
  { id: "redondos", label: "Redondos" },
  { id: "cuadrados", label: "Modernos" },
  { id: "sol", label: "De sol" },
  { id: "aviador", label: "Aviador" },
];

export const ACCESSORY_STYLES = [
  { id: "ninguno", label: "Ninguno" },
  { id: "aretes", label: "Aretes" },
  { id: "argollas", label: "Argollas" },
  { id: "audifonos", label: "Audífonos" },
  { id: "gorra", label: "Gorra" },
];

export const OUTFIT_STYLES = [
  { id: "camiseta", label: "Camiseta" },
  { id: "cuelloAlto", label: "Cuello alto" },
  { id: "hoodie", label: "Sudadera" },
  { id: "blazer", label: "Blazer" },
];

export const OUTFIT_COLORS = [
  { id: "esmeralda", label: "Esmeralda", fill: "#10B981", dark: "#059669" },
  { id: "carbon", label: "Carbón", fill: "#2B2D31", dark: "#1B1C1F" },
  { id: "marino", label: "Marino", fill: "#23436E", dark: "#172E4E" },
  { id: "terracota", label: "Terracota", fill: "#B85C41", dark: "#91432C" },
  { id: "crema", label: "Arena", fill: "#DDD4C4", dark: "#BFB39E" },
  { id: "oliva", label: "Oliva", fill: "#4E6E52", dark: "#37513B" },
];

export const BG_COLORS = [
  { id: "menta", label: "Menta suave", fill: "#D7EFE5", accent: "#B8E4D2" },
  { id: "pizarra", label: "Grafito", fill: "#2B313B", accent: "#1F242C" },
  { id: "bosque", label: "Bosque", fill: "#18392B", accent: "#10281E" },
  { id: "cielo", label: "Cielo", fill: "#D9E8F6", accent: "#BED7EE" },
  { id: "arena", label: "Arena", fill: "#EFE5D6", accent: "#DFD0B8" },
  { id: "lavanda", label: "Niebla", fill: "#E2DFF1", accent: "#CCC7E6" },
  { id: "coral", label: "Durazno", fill: "#F5DFD7", accent: "#E9C7BA" },
  { id: "oceano", label: "Azul noche", fill: "#1B2A42", accent: "#121E30" },
];

export const DEFAULT_AVATAR_CONFIG = {
  piel: "trigueno",
  cabello: "corto",
  colorCabello: "castanoOscuro",
  ojos: "natural",
  colorOjos: "cafe",
  cejas: "natural",
  boca: "sonrisa",
  barba: "ninguna",
  lentes: "ninguno",
  accesorio: "ninguno",
  ropa: "camiseta",
  colorRopa: "esmeralda",
  fondo: "bosque",
};

function validarId(lista, valor, fallback) {
  return lista.some((x) => x.id === valor) ? valor : fallback;
}

export function normalizarAvatarConfig(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    piel: validarId(SKIN_TONES, src.piel, DEFAULT_AVATAR_CONFIG.piel),
    cabello: validarId(HAIR_STYLES, src.cabello, DEFAULT_AVATAR_CONFIG.cabello),
    colorCabello: validarId(HAIR_COLORS, src.colorCabello, DEFAULT_AVATAR_CONFIG.colorCabello),
    ojos: validarId(EYE_STYLES, src.ojos, DEFAULT_AVATAR_CONFIG.ojos),
    colorOjos: validarId(EYE_COLORS, src.colorOjos, DEFAULT_AVATAR_CONFIG.colorOjos),
    cejas: validarId(EYEBROW_STYLES, src.cejas, DEFAULT_AVATAR_CONFIG.cejas),
    boca: validarId(MOUTH_STYLES, src.boca, DEFAULT_AVATAR_CONFIG.boca),
    barba: validarId(BEARD_STYLES, src.barba, DEFAULT_AVATAR_CONFIG.barba),
    lentes: validarId(GLASSES_STYLES, src.lentes, DEFAULT_AVATAR_CONFIG.lentes),
    accesorio: validarId(ACCESSORY_STYLES, src.accesorio, DEFAULT_AVATAR_CONFIG.accesorio),
    ropa: validarId(OUTFIT_STYLES, src.ropa, DEFAULT_AVATAR_CONFIG.ropa),
    colorRopa: validarId(OUTFIT_COLORS, src.colorRopa, DEFAULT_AVATAR_CONFIG.colorRopa),
    fondo: validarId(BG_COLORS, src.fondo, DEFAULT_AVATAR_CONFIG.fondo),
  };
}

function pickRandom(lista) {
  return lista[Math.floor(Math.random() * lista.length)].id;
}

export function generarAvatarAleatorio() {
  const usarLentes = Math.random() < 0.35;
  const usarBarba = Math.random() < 0.32;
  const usarAccesorio = Math.random() < 0.32;
  const lentesOpciones = GLASSES_STYLES.filter((g) => g.id !== "ninguno");
  const barbaOpciones = BEARD_STYLES.filter((b) => b.id !== "ninguna");
  const accOpciones = ACCESSORY_STYLES.filter((a) => a.id !== "ninguno");

  return {
    piel: pickRandom(SKIN_TONES),
    cabello: pickRandom(HAIR_STYLES),
    colorCabello: pickRandom(HAIR_COLORS),
    ojos: pickRandom(EYE_STYLES),
    colorOjos: pickRandom(EYE_COLORS),
    cejas: pickRandom(EYEBROW_STYLES),
    boca: pickRandom(MOUTH_STYLES),
    barba: usarBarba ? pickRandom(barbaOpciones) : "ninguna",
    lentes: usarLentes ? pickRandom(lentesOpciones) : "ninguno",
    accesorio: usarAccesorio ? pickRandom(accOpciones) : "ninguno",
    ropa: pickRandom(OUTFIT_STYLES),
    colorRopa: pickRandom(OUTFIT_COLORS),
    fondo: pickRandom(BG_COLORS),
  };
}

export function leerAvatarLocal() {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(AVATAR_STORAGE_KEY);
    if (!raw) return null;
    return normalizarAvatarConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function guardarAvatarLocal(config) {
  if (typeof window === "undefined") return;
  try {
    const normalized = normalizarAvatarConfig(config);
    localStorage.setItem(AVATAR_STORAGE_KEY, JSON.stringify(normalized));
    window.dispatchEvent(new CustomEvent(AVATAR_UPDATED_EVENT, { detail: normalized }));
  } catch {
    // ignore storage quota errors
  }
}
