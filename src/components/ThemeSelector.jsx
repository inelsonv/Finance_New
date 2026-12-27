import React from "react";
import { Moon, Sun } from "lucide-react";
import { normalizarTema } from "../lib/themes";

export default function ThemeSelector({ currentTheme, onSelectTheme }) {
  const modoActual = normalizarTema(currentTheme);
  const esOscuro = modoActual === "dark";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div
        className="despensa-perfil-segmented"
        role="radiogroup"
        aria-label="Modo de apariencia"
      >
        <span
          className={`despensa-perfil-seg-thumb${!esOscuro ? " is-second" : ""}`}
          aria-hidden="true"
        />
        <button
          type="button"
          role="radio"
          aria-checked={esOscuro}
          className={`despensa-tab-font despensa-perfil-seg-btn${esOscuro ? " is-active" : ""}`}
          onClick={() => onSelectTheme?.("dark")}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 7,
            minHeight: 40,
          }}
        >
          <Moon size={15} />
          <span>Modo oscuro</span>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={!esOscuro}
          className={`despensa-tab-font despensa-perfil-seg-btn${!esOscuro ? " is-active" : ""}`}
          onClick={() => onSelectTheme?.("light")}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 7,
            minHeight: 40,
          }}
        >
          <Sun size={15} />
          <span>Modo normal</span>
        </button>
      </div>

      <div style={{ fontSize: 12.5, color: "var(--ink-soft)", lineHeight: 1.45 }}>
        {esOscuro
          ? "Acabado negro mate de alto contraste para una lectura cómoda."
          : "Fondo claro limpio con tarjetas blancas."}
      </div>
    </div>
  );
}
