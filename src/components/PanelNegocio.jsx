import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarCheck2,
  Check,
  Clock,
  LogOut,
  MapPin,
  Megaphone,
  MessageSquare,
  Moon,
  Phone,
  Plus,
  RefreshCw,
  Sun,
  Trash2,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  NEGOCIOS_PERFILES,
  RESERVAS_NEGOCIOS_KEY,
  MENU_OVERRIDES_NEGOCIO_PREFIX,
  PUBS_NEGOCIO_PREFIX,
  aplicarMenuOverrides,
  leerReservasNegocios,
  guardarReservasNegocios,
  leerMenuOverridesNegocio,
  guardarMenuOverridesNegocio,
  leerPublicacionesNegocio,
  guardarPublicacionesNegocio,
} from "../lib/negociosConfig";
import {
  fusionarListasReservas,
  guardarConfigPublicaNegocioEnNube,
  guardarOActualizarReservaDesdeNegocio,
  registrarCuentaNegocioEnFirestore,
  watchConfigPublicaNegocio,
  watchReservasParaNegocio,
} from "../lib/negociosFirestore";
import { SmartFinanceMark } from "./SmartFinanceLogo.jsx";

const ESTADOS_RESERVA = ["Pendiente", "Confirmada", "En mesa", "Completada", "Cancelada"];
const CATEGORIAS_MENU = ["Entradas", "Platos fuertes", "Brunch", "Postres", "Bebidas"];

function formatMoney(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return (
    "$" +
    v.toLocaleString("es-DO", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })
  );
}

function formatHora12(hora24) {
  if (!hora24) return "";
  const [hStr, mStr = "00"] = String(hora24).split(":");
  const h = parseInt(hStr, 10);
  if (Number.isNaN(h)) return hora24;
  const sufijo = h >= 12 ? "p. m." : "a. m.";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${sufijo}`;
}

function formatFechaCorta(fechaStr) {
  if (!fechaStr) return "";
  const parts = String(fechaStr).split("-").map(Number);
  if (parts.length < 3 || parts.some(Number.isNaN)) return fechaStr;
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const [y, m, d] = parts;
  return `${d} ${meses[m - 1] || m} ${y}`;
}

function estadoClase(estado) {
  if (estado === "Confirmada" || estado === "Completada") return "is-ok";
  if (estado === "En mesa") return "is-active";
  if (estado === "Cancelada") return "is-cancelled";
  return "is-pending";
}

function calcularStats(lista) {
  const arr = Array.isArray(lista) ? lista : [];
  const activas = arr.filter((r) => r.estado !== "Cancelada");
  return {
    totalReservas: arr.length,
    pendientes: arr.filter((r) => (r.estado || "Pendiente") === "Pendiente").length,
    confirmadas: arr.filter((r) => r.estado === "Confirmada" || r.estado === "En mesa").length,
    comensalesActivos: activas.reduce((acc, r) => acc + (Number(r.personas) || 0), 0),
    consumoEstimadoActivo: activas.reduce((acc, r) => acc + (Number(r.montoEstimado) || 0), 0),
  };
}

function esRespuestaJson(resp) {
  return Boolean(resp && (resp.headers.get("content-type") || "").toLowerCase().includes("application/json"));
}

export default function PanelNegocio({
  negocioId: negocioIdProp,
  token,
  authUser,
  session,
  theme = "dark",
  onSelectTheme,
  onLogout,
}) {
  const negocioId = negocioIdProp || session?.negocioId || "el-nido";
  const negocioBase = NEGOCIOS_PERFILES[negocioId] || NEGOCIOS_PERFILES["el-nido"];

  const [tab, setTab] = useState("reservas"); // "reservas" | "menu" | "publicaciones"
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  const [reservas, setReservas] = useState(() =>
    leerReservasNegocios().filter((r) => r.negocioId === negocioId)
  );
  const [menuOverrides, setMenuOverrides] = useState(() => leerMenuOverridesNegocio(negocioId));
  const [customPublicaciones, setCustomPublicaciones] = useState(() =>
    leerPublicacionesNegocio(negocioId)
  );

  const [filtroEstado, setFiltroEstado] = useState("Todas");
  const [notasDraft, setNotasDraft] = useState({});
  const [savingReservaId, setSavingReservaId] = useState(null);

  // Estado de edición de menú
  const [nuevoPlatoAbierto, setNuevoPlatoAbierto] = useState(false);
  const [platoNombre, setPlatoNombre] = useState("");
  const [platoCategoria, setPlatoCategoria] = useState("Platos fuertes");
  const [platoPrecio, setPlatoPrecio] = useState("");
  const [platoDesc, setPlatoDesc] = useState("");
  const [precioEditandoId, setPrecioEditandoId] = useState(null);
  const [precioEditValor, setPrecioEditValor] = useState("");
  const [savingMenu, setSavingMenu] = useState(false);

  // Estado de publicaciones
  const [pubTitulo, setPubTitulo] = useState("");
  const [pubTema, setPubTema] = useState("Restaurante · Especial del día");
  const [pubCuerpo, setPubCuerpo] = useState("");
  const [pubDestacadoTexto, setPubDestacadoTexto] = useState("");
  const [pubDestacadoDetalle, setPubDestacadoDetalle] = useState("");
  const [savingPub, setSavingPub] = useState(false);

  const esOscuro = theme !== "light";

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? "" : prev));
    }, 3000);
  }, []);

  const getBearerToken = useCallback(async () => {
    if (token) return token;
    if (authUser && typeof authUser.getIdToken === "function") {
      try {
        return await authUser.getIdToken();
      } catch {
        return null;
      }
    }
    return null;
  }, [token, authUser]);

  const cargarDesdeLocal = useCallback(() => {
    const resLocal = leerReservasNegocios().filter((r) => r.negocioId === negocioId);
    setReservas((prev) => fusionarListasReservas([prev, resLocal], negocioId));
    setMenuOverrides((prev) => prev || leerMenuOverridesNegocio(negocioId));
    setCustomPublicaciones((prev) => (prev && prev.length > 0 ? prev : leerPublicacionesNegocio(negocioId)));
  }, [negocioId]);

  const cargarPanel = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError("");

      const localesRes = leerReservasNegocios().filter((r) => r.negocioId === negocioId);
      const localMenu = leerMenuOverridesNegocio(negocioId);
      const localPubs = leerPublicacionesNegocio(negocioId);

      try {
        const bearer = await getBearerToken();
        if (bearer) {
          const resp = await fetch(`/api/negocios/${encodeURIComponent(negocioId)}/panel`, {
            headers: { Authorization: `Bearer ${bearer}` },
            cache: "no-store",
          });
          if (resp.status === 401 && esRespuestaJson(resp) && token && !authUser) {
            onLogout?.();
            return;
          }
          if (resp.ok && esRespuestaJson(resp)) {
            const data = await resp.json().catch(() => null);
            if (data?.ok) {
              setReservas((prev) => {
                const mergedRes = fusionarListasReservas(
                  [prev, data.reservas || [], localesRes],
                  negocioId
                );
                return mergedRes;
              });
              // Promover a Firestore cualquier reserva recibida por API que todavía no esté en la nube
              if (authUser?.uid && Array.isArray(data.reservas) && data.reservas.length > 0) {
                data.reservas.slice(0, 30).forEach((r) => {
                  guardarOActualizarReservaDesdeNegocio(negocioId, authUser.uid, r.id, {}, r).catch(() => {});
                });
              }
              if (data.menuOverrides) {
                const hasOverrides =
                  Object.keys(data.menuOverrides.availability || {}).length > 0 ||
                  Object.keys(data.menuOverrides.priceOverrides || {}).length > 0 ||
                  (Array.isArray(data.menuOverrides.customDishes) && data.menuOverrides.customDishes.length > 0);
                if (hasOverrides) {
                  setMenuOverrides(data.menuOverrides);
                  guardarMenuOverridesNegocio(negocioId, data.menuOverrides);
                }
              }
              if (Array.isArray(data.customPublicaciones) && data.customPublicaciones.length > 0) {
                setCustomPublicaciones(data.customPublicaciones);
                guardarPublicacionesNegocio(negocioId, data.customPublicaciones);
              }
              return;
            }
          }
        }
        // Entorno estático (ej. GitHub Pages sin servidor Express): fusionar con local y mantener Firestore vivo
        setReservas((prev) => fusionarListasReservas([prev, localesRes], negocioId));
        setMenuOverrides((prev) => prev || localMenu);
        setCustomPublicaciones((prev) => (prev && prev.length > 0 ? prev : localPubs));
      } catch {
        setReservas((prev) => fusionarListasReservas([prev, localesRes], negocioId));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [negocioId, token, authUser, getBearerToken, onLogout]
  );

  // Registro del UID del negocio + escucha en tiempo real en Firebase Firestore
  useEffect(() => {
    let active = true;
    if (authUser?.uid) {
      registrarCuentaNegocioEnFirestore(authUser, negocioId).catch(() => {});
    }

    const unsubReservas = authUser?.uid
      ? watchReservasParaNegocio(negocioId, authUser.uid, (cloudReservas) => {
          if (!active) return;
          const localesRes = leerReservasNegocios().filter((r) => r.negocioId === negocioId);
          setReservas((prev) => {
            const merged = fusionarListasReservas([prev, localesRes, cloudReservas], negocioId);
            return merged;
          });
          setLoading(false);
        })
      : () => {};

    const unsubConfig = watchConfigPublicaNegocio(
      negocioId,
      authUser?.uid || null,
      ({ menuOverrides: m, customPublicaciones: p }) => {
        if (!active) return;
        if (m) {
          setMenuOverrides(m);
          guardarMenuOverridesNegocio(negocioId, m);
        }
        if (Array.isArray(p)) {
          setCustomPublicaciones(p);
          guardarPublicacionesNegocio(negocioId, p);
        }
      }
    );

    return () => {
      active = false;
      unsubReservas();
      unsubConfig();
    };
  }, [negocioId, authUser]);

  useEffect(() => {
    cargarPanel(false);
  }, [cargarPanel]);

  useEffect(() => {
    const onStorage = (e) => {
      if (
        !e.key ||
        e.key === RESERVAS_NEGOCIOS_KEY ||
        e.key === `${MENU_OVERRIDES_NEGOCIO_PREFIX}${negocioId}` ||
        e.key === `${PUBS_NEGOCIO_PREFIX}${negocioId}`
      ) {
        cargarDesdeLocal();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [negocioId, cargarDesdeLocal]);

  const handleLogoutClick = async () => {
    if (token) {
      try {
        await fetch("/api/negocio-auth/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {}
    }
    onLogout?.();
  };

  const persistirReservaLocal = (reservaId, patch) => {
    const nowIso = new Date().toISOString();
    const todas = leerReservasNegocios();
    const nextTodas = todas.map((r) =>
      r.id === reservaId ? { ...r, ...patch, actualizadaEn: nowIso } : r
    );
    guardarReservasNegocios(nextTodas);
    setReservas((prev) =>
      prev.map((r) =>
        r.id === reservaId ? { ...r, ...patch, actualizadaEn: nowIso } : r
      )
    );
  };

  const actualizarReserva = async (reservaId, payload, mensajeExito) => {
    setSavingReservaId(reservaId);
    setError("");
    try {
      const reservaActual = reservas.find((r) => r.id === reservaId) || null;
      persistirReservaLocal(reservaId, payload);

      // 1. Guardar en Firebase Firestore en tiempo real para que el cliente vea el cambio al instante
      await guardarOActualizarReservaDesdeNegocio(
        negocioId,
        authUser?.uid || null,
        reservaId,
        payload,
        reservaActual
      );

      // 2. Respaldo con servidor Express si está disponible
      const bearer = await getBearerToken();
      if (bearer) {
        try {
          const resp = await fetch(
            `/api/negocios/${encodeURIComponent(negocioId)}/reservas/${encodeURIComponent(reservaId)}`,
            {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${bearer}`,
              },
              body: JSON.stringify(payload),
            }
          );
          if (resp.ok && esRespuestaJson(resp)) {
            const data = await resp.json().catch(() => null);
            if (data?.ok && data?.reserva) {
              persistirReservaLocal(reservaId, data.reserva);
            }
          }
        } catch {}
      }
      showToast(mensajeExito || "Reserva actualizada");
    } finally {
      setSavingReservaId(null);
    }
  };

  const aplicarCambioMenuLocal = (mutator) => {
    const actual = menuOverrides || { availability: {}, priceOverrides: {}, customDishes: [] };
    const next = mutator({
      availability: { ...(actual.availability || {}) },
      priceOverrides: { ...(actual.priceOverrides || {}) },
      customDishes: Array.isArray(actual.customDishes) ? [...actual.customDishes] : [],
    });
    setMenuOverrides(next);
    guardarMenuOverridesNegocio(negocioId, next);
    guardarConfigPublicaNegocioEnNube(negocioId, authUser?.uid || null, {
      menuOverrides: next,
    }).catch(() => {});
    return next;
  };

  const sincronizarMenuServidor = async (body) => {
    const bearer = await getBearerToken();
    if (!bearer) return;
    try {
      const resp = await fetch(`/api/negocios/${encodeURIComponent(negocioId)}/menu`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${bearer}`,
        },
        body: JSON.stringify(body),
      });
      if (resp.ok && esRespuestaJson(resp)) {
        const data = await resp.json().catch(() => null);
        if (data?.ok && data?.menuOverrides) {
          setMenuOverrides(data.menuOverrides);
          guardarMenuOverridesNegocio(negocioId, data.menuOverrides);
        }
      }
    } catch {}
  };

  const toggleDisponibilidadPlato = async (plato) => {
    setSavingMenu(true);
    setError("");
    const nuevoEstado = !plato.disponible;
    try {
      aplicarCambioMenuLocal((draft) => {
        const customIdx = draft.customDishes.findIndex((d) => d.id === plato.id);
        if (customIdx !== -1) {
          draft.customDishes[customIdx] = {
            ...draft.customDishes[customIdx],
            disponible: nuevoEstado,
          };
        } else {
          draft.availability[plato.id] = nuevoEstado;
        }
        return draft;
      });
      await sincronizarMenuServidor({
        action: "toggle-availability",
        dishId: plato.id,
        disponible: nuevoEstado,
      });
      showToast(
        nuevoEstado
          ? `"${plato.nombre}" marcado disponible`
          : `"${plato.nombre}" marcado agotado`
      );
    } finally {
      setSavingMenu(false);
    }
  };

  const guardarPrecioPlato = async (dishId) => {
    const precioNum = Number(precioEditValor);
    if (!Number.isFinite(precioNum) || precioNum < 1) {
      setError("Ingresa un precio válido mayor a 0.");
      return;
    }
    const cleanPrecio = Math.round(precioNum);
    setSavingMenu(true);
    setError("");
    try {
      aplicarCambioMenuLocal((draft) => {
        const customIdx = draft.customDishes.findIndex((d) => d.id === dishId);
        if (customIdx !== -1) {
          draft.customDishes[customIdx] = {
            ...draft.customDishes[customIdx],
            precio: cleanPrecio,
          };
        } else {
          draft.priceOverrides[dishId] = cleanPrecio;
        }
        return draft;
      });
      await sincronizarMenuServidor({
        action: "update-price",
        dishId,
        precio: cleanPrecio,
      });
      setPrecioEditandoId(null);
      setPrecioEditValor("");
      showToast("Precio actualizado en el menú público");
    } finally {
      setSavingMenu(false);
    }
  };

  const agregarPlato = async (e) => {
    e.preventDefault();
    const nombre = platoNombre.trim();
    const precioNum = Number(platoPrecio);
    if (!nombre || !Number.isFinite(precioNum) || precioNum < 1) {
      setError("Ingresa un nombre y precio válido para el plato.");
      return;
    }
    setSavingMenu(true);
    setError("");
    const nuevo = {
      id: `en-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      categoria: platoCategoria,
      nombre,
      descripcion: platoDesc.trim() || "Especialidad del día en El Nido.",
      precio: Math.round(precioNum),
      destacado: false,
      disponible: true,
    };
    try {
      aplicarCambioMenuLocal((draft) => {
        draft.customDishes = [nuevo, ...draft.customDishes].slice(0, 40);
        return draft;
      });
      await sincronizarMenuServidor({
        action: "add-dish",
        nombre: nuevo.nombre,
        categoria: nuevo.categoria,
        precio: nuevo.precio,
        descripcion: nuevo.descripcion,
      });
      setPlatoNombre("");
      setPlatoPrecio("");
      setPlatoDesc("");
      setNuevoPlatoAbierto(false);
      showToast("Plato agregado al menú de El Nido");
    } finally {
      setSavingMenu(false);
    }
  };

  const eliminarPlatoPersonalizado = async (dishId) => {
    setSavingMenu(true);
    setError("");
    try {
      aplicarCambioMenuLocal((draft) => {
        draft.customDishes = draft.customDishes.filter((d) => d.id !== dishId);
        return draft;
      });
      await sincronizarMenuServidor({ action: "delete-dish", dishId });
      showToast("Plato eliminado del menú");
    } finally {
      setSavingMenu(false);
    }
  };

  const crearPublicacion = async (e) => {
    e.preventDefault();
    const titulo = pubTitulo.trim();
    const cuerpo = pubCuerpo.trim();
    if (!titulo || !cuerpo) return;
    setSavingPub(true);
    setError("");

    const nueva = {
      id: `negocio-${negocioId}-pub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      autorTipo: "negocio",
      negocioId,
      tema: pubTema.trim() || "Restaurante · Novedad",
      cadencia: "Nuevo",
      prioridad: 99,
      titulo,
      cuerpo,
      lista:
        pubDestacadoTexto.trim() && pubDestacadoDetalle.trim()
          ? [{ texto: pubDestacadoTexto.trim(), detalle: pubDestacadoDetalle.trim() }]
          : [],
      accionNegocio: { label: "Reservar mesa", negocioId, abrirReserva: true },
      creadaEn: new Date().toISOString(),
    };

    try {
      const nextPubs = [nueva, ...customPublicaciones].slice(0, 20);
      setCustomPublicaciones(nextPubs);
      guardarPublicacionesNegocio(negocioId, nextPubs);
      await guardarConfigPublicaNegocioEnNube(negocioId, authUser?.uid || null, {
        customPublicaciones: nextPubs,
      }).catch(() => {});

      const bearer = await getBearerToken();
      if (bearer) {
        try {
          const resp = await fetch(`/api/negocios/${encodeURIComponent(negocioId)}/publicaciones`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${bearer}`,
            },
            body: JSON.stringify({
              titulo,
              tema: nueva.tema,
              cuerpo,
              destacadoTexto: pubDestacadoTexto.trim(),
              destacadoDetalle: pubDestacadoDetalle.trim(),
            }),
          });
          if (resp.ok && esRespuestaJson(resp)) {
            const data = await resp.json().catch(() => null);
            if (data?.ok && Array.isArray(data.customPublicaciones)) {
              setCustomPublicaciones(data.customPublicaciones);
              guardarPublicacionesNegocio(negocioId, data.customPublicaciones);
            }
          }
        } catch {}
      }

      setPubTitulo("");
      setPubCuerpo("");
      setPubDestacadoTexto("");
      setPubDestacadoDetalle("");
      showToast("Publicación visible en el perfil de El Nido");
    } finally {
      setSavingPub(false);
    }
  };

  const eliminarPublicacion = async (pubId) => {
    setError("");
    const nextPubs = customPublicaciones.filter((p) => p.id !== pubId);
    setCustomPublicaciones(nextPubs);
    guardarPublicacionesNegocio(negocioId, nextPubs);
    guardarConfigPublicaNegocioEnNube(negocioId, authUser?.uid || null, {
      customPublicaciones: nextPubs,
    }).catch(() => {});

    const bearer = await getBearerToken();
    if (bearer) {
      try {
        await fetch(
          `/api/negocios/${encodeURIComponent(negocioId)}/publicaciones/${encodeURIComponent(pubId)}`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${bearer}` },
          }
        );
      } catch {}
    }
    showToast("Publicación eliminada");
  };

  const menuCompleto = useMemo(
    () => aplicarMenuOverrides(negocioBase.menu, menuOverrides),
    [negocioBase.menu, menuOverrides]
  );

  const stats = useMemo(() => calcularStats(reservas), [reservas]);

  const reservasFiltradas = useMemo(() => {
    if (filtroEstado === "Todas") return reservas;
    return reservas.filter((r) => (r.estado || "Pendiente") === filtroEstado);
  }, [reservas, filtroEstado]);

  return (
    <div className="despensa-biz-portal-shell">
      <header className="despensa-biz-portal-header">
        <div className="despensa-biz-portal-header-inner">
          <div className="despensa-biz-portal-brand">
            <img
              src={negocioBase.fotoPerfil}
              alt={negocioBase.nombre}
              className="despensa-biz-portal-logo"
            />
            <div>
              <div className="despensa-biz-portal-title-row">
                <h1 className="despensa-tab-font">{negocioBase.nombre}</h1>
                <span className="despensa-biz-portal-role">Portal Negocio</span>
              </div>
              <div className="despensa-biz-portal-sub">
                {negocioBase.handle} · Usuario:{" "}
                <strong className="despensa-mono">{session?.usuario || "elnido"}</strong>
              </div>
            </div>
          </div>

          <div className="despensa-biz-portal-actions">
            <button
              type="button"
              onClick={() => cargarPanel(true)}
              disabled={refreshing}
              className="despensa-biz-icon-btn"
              title="Actualizar reservas y datos"
              aria-label="Actualizar"
            >
              <RefreshCw size={16} className={refreshing ? "despensa-spin" : ""} />
            </button>
            {typeof onSelectTheme === "function" && (
              <button
                type="button"
                onClick={() => onSelectTheme(esOscuro ? "light" : "dark")}
                className="despensa-biz-icon-btn"
                title={esOscuro ? "Modo normal" : "Modo oscuro"}
                aria-label="Cambiar tema"
              >
                {esOscuro ? <Sun size={16} /> : <Moon size={16} />}
              </button>
            )}
            <button
              type="button"
              onClick={handleLogoutClick}
              className="despensa-biz-logout-btn"
            >
              <LogOut size={15} />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>
      </header>

      <main className="despensa-biz-portal-main">
        {/* KPIs del restaurante */}
        <section className="despensa-biz-kpi-grid" aria-label="Resumen de El Nido">
          <div className="despensa-biz-kpi-card">
            <span className="despensa-biz-kpi-label">Reservas recibidas</span>
            <strong className="despensa-mono despensa-biz-kpi-val">{stats.totalReservas}</strong>
            <span className="despensa-biz-kpi-note">
              {stats.pendientes} pendiente{stats.pendientes === 1 ? "" : "s"} por confirmar
            </span>
          </div>
          <div className="despensa-biz-kpi-card">
            <span className="despensa-biz-kpi-label">Confirmadas / En mesa</span>
            <strong className="despensa-mono despensa-biz-kpi-val" style={{ color: "var(--sage)" }}>
              {stats.confirmadas}
            </strong>
            <span className="despensa-biz-kpi-note">Sincronizadas con clientes</span>
          </div>
          <div className="despensa-biz-kpi-card">
            <span className="despensa-biz-kpi-label">Comensales activos</span>
            <strong className="despensa-mono despensa-biz-kpi-val">{stats.comensalesActivos}</strong>
            <span className="despensa-biz-kpi-note">{negocioBase.zonas.join(" · ")}</span>
          </div>
          <div className="despensa-biz-kpi-card">
            <span className="despensa-biz-kpi-label">Consumo estimado</span>
            <strong className="despensa-mono despensa-biz-kpi-val">
              {formatMoney(stats.consumoEstimadoActivo)}
            </strong>
            <span className="despensa-biz-kpi-note">
              {menuCompleto.filter((p) => p.disponible).length} de {menuCompleto.length} platos activos
            </span>
          </div>
        </section>

        {error && (
          <div className="despensa-welcome-error" role="alert" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}

        {toast && (
          <div className="despensa-biz-toast" role="status">
            <Check size={15} />
            <span>{toast}</span>
          </div>
        )}

        {/* Navegación del panel */}
        <div className="despensa-biz-tabs" role="tablist" aria-label="Secciones de El Nido">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "reservas"}
            className={`despensa-biz-tab-btn${tab === "reservas" ? " is-active" : ""}`}
            onClick={() => setTab("reservas")}
          >
            <CalendarCheck2 size={16} />
            <span>Reservas ({reservas.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "menu"}
            className={`despensa-biz-tab-btn${tab === "menu" ? " is-active" : ""}`}
            onClick={() => setTab("menu")}
          >
            <UtensilsCrossed size={16} />
            <span>Menú ({menuCompleto.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "publicaciones"}
            className={`despensa-biz-tab-btn${tab === "publicaciones" ? " is-active" : ""}`}
            onClick={() => setTab("publicaciones")}
          >
            <Megaphone size={16} />
            <span>Publicaciones ({customPublicaciones.length + negocioBase.publicaciones.length})</span>
          </button>
        </div>

        {/* TAB 1: RESERVAS */}
        {tab === "reservas" && (
          <section className="despensa-biz-section">
            <div className="despensa-biz-filter-row">
              {["Todas", ...ESTADOS_RESERVA].map((est) => (
                <button
                  key={est}
                  type="button"
                  className={`despensa-biz-filter-btn${filtroEstado === est ? " is-active" : ""}`}
                  onClick={() => setFiltroEstado(est)}
                >
                  {est}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="despensa-biz-empty">Cargando reservas de El Nido…</div>
            ) : reservasFiltradas.length === 0 ? (
              <div className="despensa-biz-empty">
                <CalendarCheck2 size={28} />
                <strong className="despensa-tab-font">
                  {reservas.length === 0
                    ? "Aún no hay reservas desde Smart Finance"
                    : `No hay reservas en estado "${filtroEstado}"`}
                </strong>
                <p>
                  Cuando un usuario haga una reserva desde el perfil de <strong>El Nido</strong> en
                  Smart Finance, aparecerá aquí al instante para que puedas confirmarla, cambiar su
                  estado o responderle.
                </p>
              </div>
            ) : (
              <div className="despensa-biz-reservas-list">
                {reservasFiltradas.map((res) => {
                  const busy = savingReservaId === res.id;
                  const estadoActual = res.estado || "Pendiente";
                  const draftVal =
                    notasDraft[res.id] !== undefined
                      ? notasDraft[res.id]
                      : res.respuestaNegocio || "";
                  return (
                    <article key={res.id} className="despensa-biz-reserva-card">
                      <div className="despensa-biz-reserva-head">
                        <div>
                          <div className="despensa-biz-reserva-client">
                            <strong>{res.clienteNombre || "Cliente"}</strong>
                            {res.clienteEmail && <span>{res.clienteEmail}</span>}
                          </div>
                          <div className="despensa-biz-reserva-when">
                            <span>{formatFechaCorta(res.fecha)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatHora12(res.hora)}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {res.personas} {res.personas === 1 ? "persona" : "personas"}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{res.zona}</span>
                          </div>
                        </div>

                        <div className="despensa-biz-reserva-right">
                          <span className={`despensa-biz-status ${estadoClase(estadoActual)}`}>
                            {estadoActual}
                          </span>
                          {res.montoEstimado > 0 && (
                            <span className="despensa-mono despensa-biz-reserva-amount">
                              {formatMoney(res.montoEstimado)}
                            </span>
                          )}
                        </div>
                      </div>

                      {res.platos && res.platos.length > 0 && (
                        <div className="despensa-biz-reserva-dishes">
                          <strong>Preselección:</strong>{" "}
                          {res.platos.map((p) => `${p.cantidad}× ${p.nombre}`).join(" · ")}
                        </div>
                      )}

                      {res.notas && (
                        <div className="despensa-biz-reserva-note">
                          <MessageSquare size={13} />
                          <span>Nota del cliente: {res.notas}</span>
                        </div>
                      )}

                      <div className="despensa-biz-reserva-controls">
                        <div className="despensa-biz-state-actions">
                          {ESTADOS_RESERVA.map((est) => (
                            <button
                              key={est}
                              type="button"
                              disabled={busy || estadoActual === est}
                              onClick={() =>
                                actualizarReserva(
                                  res.id,
                                  { estado: est },
                                  `Reserva marcada como "${est}"`
                                )
                              }
                              className={`despensa-biz-state-btn${estadoActual === est ? " is-current" : ""}`}
                            >
                              {est}
                            </button>
                          ))}
                        </div>

                        <div className="despensa-biz-reply-row">
                          <input
                            type="text"
                            value={draftVal}
                            onChange={(e) =>
                              setNotasDraft((prev) => ({ ...prev, [res.id]: e.target.value }))
                            }
                            placeholder="Mensaje para el cliente (ej. Mesa en terraza confirmada)…"
                            maxLength={240}
                            className="despensa-welcome-input despensa-biz-reply-input"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              actualizarReserva(
                                res.id,
                                { respuestaNegocio: draftVal },
                                "Mensaje enviado al cliente"
                              )
                            }
                            className="despensa-biz-save-btn"
                          >
                            Guardar mensaje
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: MENÚ */}
        {tab === "menu" && (
          <section className="despensa-biz-section">
            <div className="despensa-biz-section-bar">
              <div>
                <h2 className="despensa-tab-font">Carta de {negocioBase.nombre}</h2>
                <p>Los cambios de disponibilidad, precios o nuevos platos se reflejan en el perfil que ven los usuarios.</p>
              </div>
              <button
                type="button"
                className="despensa-biz-primary-btn"
                onClick={() => setNuevoPlatoAbierto((v) => !v)}
              >
                {nuevoPlatoAbierto ? <X size={15} /> : <Plus size={15} />}
                <span>{nuevoPlatoAbierto ? "Cancelar" : "Agregar plato"}</span>
              </button>
            </div>

            {nuevoPlatoAbierto && (
              <form onSubmit={agregarPlato} className="despensa-biz-form-card">
                <div className="despensa-biz-form-grid">
                  <div className="despensa-welcome-field">
                    <label htmlFor="biz-dish-name">Nombre del plato</label>
                    <input
                      id="biz-dish-name"
                      type="text"
                      required
                      value={platoNombre}
                      onChange={(e) => setPlatoNombre(e.target.value)}
                      placeholder="Ej. Risotto de hongos y trufa"
                      className="despensa-welcome-input"
                    />
                  </div>
                  <div className="despensa-welcome-field">
                    <label htmlFor="biz-dish-cat">Categoría</label>
                    <select
                      id="biz-dish-cat"
                      value={platoCategoria}
                      onChange={(e) => setPlatoCategoria(e.target.value)}
                      className="despensa-welcome-input"
                    >
                      {CATEGORIAS_MENU.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="despensa-welcome-field">
                    <label htmlFor="biz-dish-price">Precio (RD$)</label>
                    <input
                      id="biz-dish-price"
                      type="number"
                      min="1"
                      step="10"
                      required
                      value={platoPrecio}
                      onChange={(e) => setPlatoPrecio(e.target.value)}
                      placeholder="1250"
                      className="despensa-welcome-input despensa-mono"
                    />
                  </div>
                </div>
                <div className="despensa-welcome-field">
                  <label htmlFor="biz-dish-desc">Descripción corta</label>
                  <input
                    id="biz-dish-desc"
                    type="text"
                    value={platoDesc}
                    onChange={(e) => setPlatoDesc(e.target.value)}
                    placeholder="Ingredientes y preparación..."
                    maxLength={220}
                    className="despensa-welcome-input"
                  />
                </div>
                <div className="despensa-biz-form-actions">
                  <button
                    type="submit"
                    disabled={savingMenu}
                    className="despensa-biz-primary-btn"
                  >
                    <Check size={15} />
                    <span>{savingMenu ? "Guardando…" : "Publicar en menú"}</span>
                  </button>
                </div>
              </form>
            )}

            <div className="despensa-biz-menu-list">
              {menuCompleto.map((plato) => {
                const editandoPrecio = precioEditandoId === plato.id;
                return (
                  <div
                    key={plato.id}
                    className={`despensa-biz-menu-row${plato.disponible ? "" : " is-unavailable"}`}
                  >
                    <div className="despensa-biz-menu-info">
                      <div className="despensa-biz-menu-top">
                        <strong>{plato.nombre}</strong>
                        <span className="despensa-biz-menu-cat">{plato.categoria}</span>
                        {!plato.disponible && (
                          <span className="despensa-biz-menu-soldout">Agotado</span>
                        )}
                      </div>
                      <p>{plato.descripcion}</p>
                    </div>

                    <div className="despensa-biz-menu-controls">
                      {editandoPrecio ? (
                        <div className="despensa-biz-price-edit">
                          <input
                            type="number"
                            min="1"
                            step="10"
                            value={precioEditValor}
                            onChange={(e) => setPrecioEditValor(e.target.value)}
                            className="despensa-welcome-input despensa-mono"
                            style={{ width: 96, height: 34, padding: "0 8px" }}
                          />
                          <button
                            type="button"
                            disabled={savingMenu}
                            onClick={() => guardarPrecioPlato(plato.id)}
                            className="despensa-biz-save-btn"
                          >
                            OK
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrecioEditandoId(null)}
                            className="despensa-biz-icon-btn"
                            aria-label="Cancelar edición de precio"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPrecioEditandoId(plato.id);
                            setPrecioEditValor(String(plato.precio));
                          }}
                          className="despensa-mono despensa-biz-price-btn"
                          title="Pulsa para editar el precio"
                        >
                          {formatMoney(plato.precio)}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={savingMenu}
                        onClick={() => toggleDisponibilidadPlato(plato)}
                        className={`despensa-biz-avail-btn${plato.disponible ? " is-on" : ""}`}
                      >
                        {plato.disponible ? "Disponible" : "Agotado"}
                      </button>

                      {plato.esPersonalizado && (
                        <button
                          type="button"
                          disabled={savingMenu}
                          onClick={() => eliminarPlatoPersonalizado(plato.id)}
                          className="despensa-negocio-delete-btn"
                          aria-label={`Eliminar ${plato.nombre}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 3: PUBLICACIONES */}
        {tab === "publicaciones" && (
          <section className="despensa-biz-section">
            <form onSubmit={crearPublicacion} className="despensa-biz-form-card">
              <h2 className="despensa-tab-font" style={{ margin: "0 0 4px", fontSize: 16 }}>
                Nueva publicación para clientes
              </h2>
              <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--ink-soft)" }}>
                Publica una novedad, promoción o evento especial en el perfil de El Nido.
              </p>

              <div className="despensa-biz-form-grid">
                <div className="despensa-welcome-field">
                  <label htmlFor="biz-pub-title">Título</label>
                  <input
                    id="biz-pub-title"
                    type="text"
                    required
                    value={pubTitulo}
                    onChange={(e) => setPubTitulo(e.target.value)}
                    placeholder="Ej. Noche de vinos y brasa este jueves"
                    maxLength={120}
                    className="despensa-welcome-input"
                  />
                </div>
                <div className="despensa-welcome-field">
                  <label htmlFor="biz-pub-tema">Etiqueta / Tema</label>
                  <input
                    id="biz-pub-tema"
                    type="text"
                    value={pubTema}
                    onChange={(e) => setPubTema(e.target.value)}
                    maxLength={60}
                    className="despensa-welcome-input"
                  />
                </div>
              </div>

              <div className="despensa-welcome-field">
                <label htmlFor="biz-pub-body">Mensaje</label>
                <textarea
                  id="biz-pub-body"
                  rows={3}
                  required
                  value={pubCuerpo}
                  onChange={(e) => setPubCuerpo(e.target.value)}
                  placeholder="Cuéntale a tus clientes qué incluye la experiencia o promoción…"
                  maxLength={500}
                  className="despensa-welcome-input"
                  style={{ height: "auto", padding: "10px 12px" }}
                />
              </div>

              <div className="despensa-biz-form-grid">
                <div className="despensa-welcome-field">
                  <label htmlFor="biz-pub-hl1">Dato destacado (opcional)</label>
                  <input
                    id="biz-pub-hl1"
                    type="text"
                    value={pubDestacadoTexto}
                    onChange={(e) => setPubDestacadoTexto(e.target.value)}
                    placeholder="Ej. Menú degustación"
                    maxLength={60}
                    className="despensa-welcome-input"
                  />
                </div>
                <div className="despensa-welcome-field">
                  <label htmlFor="biz-pub-hl2">Detalle del dato (opcional)</label>
                  <input
                    id="biz-pub-hl2"
                    type="text"
                    value={pubDestacadoDetalle}
                    onChange={(e) => setPubDestacadoDetalle(e.target.value)}
                    placeholder="Ej. $2,200 / persona"
                    maxLength={60}
                    className="despensa-welcome-input"
                  />
                </div>
              </div>

              <div className="despensa-biz-form-actions">
                <button
                  type="submit"
                  disabled={savingPub}
                  className="despensa-biz-primary-btn"
                >
                  <Megaphone size={15} />
                  <span>{savingPub ? "Publicando…" : "Publicar en El Nido"}</span>
                </button>
              </div>
            </form>

            <div className="despensa-biz-pubs-list">
              {customPublicaciones.map((pub) => (
                <article key={pub.id} className="despensa-biz-pub-card">
                  <div className="despensa-biz-pub-head">
                    <div>
                      <span className="despensa-biz-menu-cat">{pub.tema}</span>
                      <h3 className="despensa-tab-font">{pub.titulo}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => eliminarPublicacion(pub.id)}
                      className="despensa-negocio-delete-btn"
                      aria-label="Eliminar publicación"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <p>{pub.cuerpo}</p>
                </article>
              ))}

              {negocioBase.publicaciones.map((pub) => (
                <article key={pub.id} className="despensa-biz-pub-card is-base">
                  <div className="despensa-biz-pub-head">
                    <div>
                      <span className="despensa-biz-menu-cat">{pub.tema} · Base</span>
                      <h3 className="despensa-tab-font">{pub.titulo}</h3>
                    </div>
                  </div>
                  <p>{pub.cuerpo}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Pie informativo del local */}
        <footer className="despensa-biz-portal-footer">
          <div className="despensa-biz-footer-meta">
            <span>
              <MapPin size={13} /> {negocioBase.direccion}
            </span>
            <span>
              <Clock size={13} /> {negocioBase.horario}
            </span>
            <span>
              <Phone size={13} /> {negocioBase.telefono}
            </span>
            <span>
              <Users size={13} /> Ticket promedio {formatMoney(negocioBase.ticketPromedio)}
            </span>
          </div>
          <div className="despensa-biz-footer-brand">
            <SmartFinanceMark size={16} />
            <span>Smart Finance para Negocios</span>
          </div>
        </footer>
      </main>
    </div>
  );
}
