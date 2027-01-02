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
    const recargarUnaVez = () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    };

    navigator.serviceWorker.addEventListener("controllerchange", recargarUnaVez);
    navigator.serviceWorker.addEventListener("message", (event) => {
      if (event.data?.type === "SW_ACTIVATED") {
        verificarNuevaVersion();
      }
    });

    let activeReg = null;
    const revisarActualizacion = () => {
      activeReg?.update?.().catch(() => {});
      verificarNuevaVersion();
    };

    window.addEventListener("load", () => {
      const swUrl = `${import.meta.env.BASE_URL}sw.js`;
      navigator.serviceWorker
        .register(swUrl, { updateViaCache: "none" })
        .then((reg) => {
          activeReg = reg;
          if (reg.waiting) {
            reg.waiting.postMessage({ type: "SKIP_WAITING" });
          }
          reg.addEventListener("updatefound", () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener("statechange", () => {
              if (nw.state === "installed" && navigator.serviceWorker.controller) {
                nw.postMessage({ type: "SKIP_WAITING" });
              }
            });
          });
          reg.update().catch(() => {});
        })
        .catch(() => {
          // si falla el registro, la app sigue funcionando normal, solo sin caché offline
        });
      verificarNuevaVersion();
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        revisarActualizacion();
      }
    });

    window.addEventListener("focus", revisarActualizacion);
    window.addEventListener("online", revisarActualizacion);
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) {
        revisarActualizacion();
      }
    });

    // Revisión periódica suave para pestañas que quedan abiertas tras un despliegue
    window.setInterval(() => {
      if (document.visibilityState === "visible") {
        revisarActualizacion();
      }
    }, 5 * 60 * 1000);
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
