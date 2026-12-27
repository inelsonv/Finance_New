export const THEMES = [
  {
    id: "dark",
    nombre: "Modo oscuro",
    categoria: "oscuro",
    categoriaLabel: "Oscuro",
    descripcion: "Negro mate de alto contraste, cómodo para la vista.",
    icon: "Moon",
    colors: {
      paper: "#18191a",
      card: "#242526",
      line: "#3a3b3c",
      lineSoft: "#2e2f30",
      ink: "#e4e6eb",
      inkSoft: "#b0b3b8",
      sage: "#22c55e",
      sageBg: "#16291e",
      stamp: "#f05252",
      amber: "#f59e0b",
      blue: "#4599ff",
    },
  },
  {
    id: "light",
    nombre: "Modo normal",
    categoria: "claro",
    categoriaLabel: "Normal",
    descripcion: "Fondo claro limpio con tarjetas blancas y alta legibilidad.",
    icon: "Sun",
    colors: {
      paper: "#f0f2f5",
      card: "#ffffff",
      line: "#dadde1",
      lineSoft: "#e9ebee",
      ink: "#1c1e21",
      inkSoft: "#65676b",
      sage: "#15803d",
      sageBg: "#e7f6ec",
      stamp: "#dc2626",
      amber: "#b45309",
      blue: "#1877f2",
    },
  },
];

export const DEFAULT_THEME = "dark";

const LIGHT_LEGACY = new Set(["light", "slate", "latte"]);

export function normalizarTema(themeId) {
  if (typeof themeId !== "string") return DEFAULT_THEME;
  const norm = themeId.trim().toLowerCase();
  if (LIGHT_LEGACY.has(norm)) return "light";
  return "dark";
}

export function getThemeById(themeId) {
  const id = normalizarTema(themeId);
  return THEMES.find((t) => t.id === id) || THEMES[0];
}
