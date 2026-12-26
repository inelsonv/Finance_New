import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import BloqueoOrientacionVertical from "./components/BloqueoOrientacionVertical.jsx";
import "./styles.css";
import { iniciarBloqueoOrientacion } from "./lib/orientacion";
import { limpiarParametroActualizacion, verificarNuevaVersion } from "./lib/actualizarApp";

limpiarParametroActualizacion();
iniciarBloqueoOrientacion();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BloqueoOrientacionVertical />
    <App />
  </React.StrictMode>
);

if ("serviceWorker" in navigator) {
  if (import.meta.env.PROD) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });

    let activeReg = null;
    window.addEventListener("load", () => {
      const swUrl = `${import.meta.env.BASE_URL}sw.js`;
      navigator.serviceWorker
        .register(swUrl, { updateViaCache: "none" })
        .then((reg) => {
          activeReg = reg;
          reg.update().catch(() => {});
        })
        .catch(() => {
          // si falla el registro, la app sigue funcionando normal, solo sin caché offline
        });
      verificarNuevaVersion();
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        activeReg?.update?.().catch(() => {});
        verificarNuevaVersion();
      }
    });
  } else {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
      .catch(() => {});
    if ("caches" in window) {
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
        .catch(() => {});
    }
  }
}
