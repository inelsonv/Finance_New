import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Calendar,
  CalendarCheck2,
  Check,
  Clock,
  MapPin,
  Minus,
  Phone,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from "lucide-react";
import {
  NEGOCIOS_PERFILES,
  RESERVAS_NEGOCIOS_KEY,
  MENU_OVERRIDES_NEGOCIO_PREFIX,
  PUBS_NEGOCIO_PREFIX,
  aplicarMenuOverrides,
  guardarReservasNegocios,
  leerReservasNegocios,
  leerMenuOverridesNegocio,
  guardarMenuOverridesNegocio,
  leerPublicacionesNegocio,
  guardarPublicacionesNegocio,
} from "../lib/negociosConfig";
import {
  eliminarReservaNegocioEnNube,
  fusionarListasReservas,
  guardarReservaNegocioEnNube,
  sincronizarReservasPendientesConNegocio,
  watchConfigPublicaNegocio,
  watchReservasClienteEnNegocio,
} from "../lib/negociosFirestore";
import { auth } from "../firebase";
import {
  FEED_DISMISSED_KEY,
  FEED_LIKED_KEY,
  FEED_MUTED_AGENTS_KEY,
  FEED_SAVED_KEY,
  guardarSetLocal,
  leerSetLocal,
} from "../lib/feedAgentesData";
import {
  addEvento,
  getPresupuestoAnualOnce,
  setPresupuestoCelda,
} from "../lib/db";
import {
  clasificarFecha,
  fechaStrEnZona,
  sumarDiasAFechaStr,
} from "../lib/quincenaConfig";
import { FeedPostCard } from "./FeedAgentes.jsx";

const MESES_LARGO = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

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

function formatFechaBonita(fechaStr) {
  if (!fechaStr) return "";
  const parts = String(fechaStr).split("-").map(Number);
  if (parts.length < 3 || parts.some(Number.isNaN)) return fechaStr;
  const [y, m, d] = parts;
  const mes = MESES_LARGO[m - 1] || String(m);
  return `${d} de ${mes.toLowerCase()} de ${y}`;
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

function elegirCategoriaPorDefecto(categoriasNombres) {
  if (!categoriasNombres || categoriasNombres.length === 0) {
    return "Salidas y restaurantes";
  }
  const patron = /restaurante|salida|ocio|entretenimiento|comida|cena|alimentaci|caf[eé]|gusto|personal/i;
  const preferida = categoriasNombres.find((nombre) => patron.test(nombre));
  return preferida || categoriasNombres[0];
}

function ModalReservaNegocio({
  negocio,
  seleccionPlatos,
  menuPorId,
  presupuestoAnual,
  presupuestoYear,
  categoriasGasto,
  diasCobro,
  onClose,
  onConfirm,
}) {
  const manana = useMemo(
    () => sumarDiasAFechaStr(fechaStrEnZona(new Date()), 1),
    []
  );

  const categoriasDisponibles = useMemo(() => {
    const nombres = (categoriasGasto || [])
      .map((c) => (typeof c === "string" ? c : c?.nombre))
      .filter(Boolean);
    const unicos = Array.from(new Set(nombres));
    if (unicos.length === 0) {
      return ["Salidas y restaurantes", "Alimentación", "Entretenimiento"];
    }
    return unicos;
  }, [categoriasGasto]);

  const itemsPreseleccionados = useMemo(() => {
    return Object.entries(seleccionPlatos || {})
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => {
        const plato = menuPorId[id];
        if (!plato) return null;
        return {
          id: plato.id,
          nombre: plato.nombre,
          precio: plato.precio,
          cantidad: qty,
          subtotal: plato.precio * qty,
        };
      })
      .filter(Boolean);
  }, [seleccionPlatos, menuPorId]);

  const totalPreseleccion = useMemo(
    () => itemsPreseleccionados.reduce((acc, item) => acc + item.subtotal, 0),
    [itemsPreseleccionados]
  );

  const [fecha, setFecha] = useState(manana);
  const [hora, setHora] = useState(negocio.horariosDisponibles?.[3] || "19:30");
  const [personas, setPersonas] = useState(2);
  const [zona, setZona] = useState(negocio.zonas?.[0] || "Salón principal");
  const [montoPersonalizado, setMontoPersonalizado] = useState(() =>
    totalPreseleccion > 0
      ? String(totalPreseleccion)
      : String((negocio.ticketPromedio || 1850) * 2)
  );
  const [montoEditadoManual, setMontoEditadoManual] = useState(false);
  const [asignarPresupuesto, setAsignarPresupuesto] = useState(true);
  const [categoria, setCategoria] = useState(() =>
    elegirCategoriaPorDefecto(categoriasDisponibles)
  );
  const [agregarCalendario, setAgregarCalendario] = useState(true);
  const [notas, setNotas] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (totalPreseleccion > 0) return;
    if (!montoEditadoManual) {
      setMontoPersonalizado(String((negocio.ticketPromedio || 1850) * personas));
    }
  }, [personas, totalPreseleccion, montoEditadoManual, negocio.ticketPromedio]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !guardando) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, guardando]);

  const periodoDestino = useMemo(
    () => clasificarFecha(fecha, diasCobro),
    [fecha, diasCobro]
  );

  const montoNumero = useMemo(() => {
    const parsed = parseFloat(String(montoPersonalizado).replace(/,/g, ""));
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
  }, [montoPersonalizado]);

  const celdaActual = useMemo(() => {
    if (!periodoDestino || !categoria) return 0;
    if (Number(periodoDestino.year) !== Number(presupuestoYear)) return 0;
    return (
      Number(
        presupuestoAnual?.[categoria]?.[String(periodoDestino.month)]?.[
          periodoDestino.quincena
        ]
      ) || 0
    );
  }, [periodoDestino, categoria, presupuestoAnual, presupuestoYear]);

  const etiquetaPeriodo = useMemo(() => {
    if (!periodoDestino) return "";
    const mesNombre = MESES_LARGO[periodoDestino.month - 1] || `Mes ${periodoDestino.month}`;
    return `${periodoDestino.quincena} · ${mesNombre} ${periodoDestino.year}`;
  }, [periodoDestino]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!fecha) {
      setErrorMsg("Selecciona una fecha para tu reserva.");
      return;
    }
    if (asignarPresupuesto && montoNumero <= 0) {
      setErrorMsg("Ingresa un monto estimado mayor a 0 para asignarlo al presupuesto.");
      return;
    }
    setErrorMsg("");
    setGuardando(true);

    try {
      let presupuestoInfo = null;
      if (asignarPresupuesto && periodoDestino && montoNumero > 0) {
        let baseMonto = celdaActual;
        if (Number(periodoDestino.year) !== Number(presupuestoYear)) {
          try {
            const docRemoto = await getPresupuestoAnualOnce(periodoDestino.year);
            baseMonto =
              Number(
                docRemoto?.[categoria]?.[String(periodoDestino.month)]?.[
                  periodoDestino.quincena
                ]
              ) || 0;
          } catch {
            baseMonto = 0;
          }
        }
        const nuevoTotal = baseMonto + montoNumero;
        await setPresupuestoCelda(
          periodoDestino.year,
          categoria,
          periodoDestino.month,
          periodoDestino.quincena,
          nuevoTotal
        );
        presupuestoInfo = {
          categoria,
          monto: montoNumero,
          year: periodoDestino.year,
          month: periodoDestino.month,
          quincena: periodoDestino.quincena,
          etiquetaPeriodo,
          totalCeldaNuevo: nuevoTotal,
        };
      }

      if (agregarCalendario) {
        const resumenPlatos =
          itemsPreseleccionados.length > 0
            ? `Platos estimados: ${itemsPreseleccionados
                .map((p) => `${p.cantidad}× ${p.nombre}`)
                .join(", ")}.`
            : "";
        const notasEvento = [
          `${personas} ${personas === 1 ? "persona" : "personas"} · ${zona}`,
          resumenPlatos,
          notas.trim(),
        ]
          .filter(Boolean)
          .join(" — ");

        await addEvento({
          titulo: `Reserva en ${negocio.nombre}`,
          tipo: "Cita",
          fecha,
          hora,
          entidadName: negocio.nombre,
          diasAviso: 1,
          estado: "Pendiente",
          notas: notasEvento,
          categoriaGasto: asignarPresupuesto ? categoria : null,
          montoEstimado: montoNumero > 0 ? montoNumero : null,
        });
      }

      let nuevaReserva = {
        id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        negocioId: negocio.id,
        negocioNombre: negocio.nombre,
        clienteUid: auth.currentUser?.uid || "",
        clienteNombre: auth.currentUser?.displayName || auth.currentUser?.email || "Cliente Smart Finance",
        clienteEmail: auth.currentUser?.email || "",
        fecha,
        hora,
        personas,
        zona,
        montoEstimado: montoNumero,
        platos: itemsPreseleccionados,
        notas: notas.trim(),
        asignadoPresupuesto: Boolean(presupuestoInfo),
        presupuestoInfo,
        agregadoCalendario: Boolean(agregarCalendario),
        estado: "Pendiente",
        respuestaNegocio: "",
        creadaEn: new Date().toISOString(),
        actualizadaEn: new Date().toISOString(),
      };

      // 1. Guardar en Firebase Firestore para entrega inmediata en tiempo real al panel del negocio
      const currentUser = auth.currentUser;
      try {
        await guardarReservaNegocioEnNube(negocio.id, nuevaReserva, currentUser);
      } catch (cloudErr) {
        console.warn("No se pudo guardar reserva en Firestore:", cloudErr?.message || cloudErr);
      }

      // 2. Respaldo adicional con el servidor Express si está disponible
      try {
        if (currentUser) {
          const idToken = await currentUser.getIdToken();
          const resp = await fetch(`/api/negocios/${encodeURIComponent(negocio.id)}/reservas`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              ...nuevaReserva,
              clienteNombre: currentUser.displayName || currentUser.email || "",
            }),
          });
          const isJson = (resp.headers.get("content-type") || "").toLowerCase().includes("application/json");
          const data = isJson ? await resp.json().catch(() => ({})) : {};
          if (resp.ok && data?.ok && data?.reserva) {
            nuevaReserva = { ...nuevaReserva, ...data.reserva };
          }
        }
      } catch {
        // continuar sin bloquear si corre en hosting estático sin /api
      }

      onConfirm(nuevaReserva);
    } catch (err) {
      console.error("Error al confirmar reserva:", err);
      setErrorMsg(
        "No se pudo guardar la reserva en este momento. Intenta de nuevo."
      );
      setGuardando(false);
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="despensa-feed-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Reservar en ${negocio.nombre}`}
      onClick={() => !guardando && onClose()}
    >
      <div
        className="despensa-negocio-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="despensa-negocio-modal-head">
          <div className="despensa-negocio-modal-brand">
            <img
              src={negocio.fotoPerfil}
              alt={negocio.nombre}
              className="despensa-negocio-modal-photo"
            />
            <div>
              <h3 className="despensa-tab-font despensa-negocio-modal-title">
                Reservar en {negocio.nombre}
              </h3>
              <div className="despensa-negocio-modal-sub">
                {negocio.ubicacion} · Sin cargo por reserva
              </div>
            </div>
          </div>
          <button
            type="button"
            className="despensa-feed-dismiss-btn"
            onClick={() => !guardando && onClose()}
            aria-label="Cerrar reserva"
          >
            <X size={18} />
          </button>
        </div>

        <form className="despensa-negocio-modal-form" onSubmit={handleSubmit}>
          <div className="despensa-negocio-modal-scroll">
            {/* Fecha y comensales */}
            <div className="despensa-negocio-form-grid">
              <label className="despensa-negocio-field">
                <span className="despensa-negocio-label">Fecha</span>
                <input
                  type="date"
                  value={fecha}
                  min={fechaStrEnZona(new Date())}
                  onChange={(e) => setFecha(e.target.value)}
                  className="despensa-negocio-input"
                  required
                />
              </label>

              <div className="despensa-negocio-field">
                <span className="despensa-negocio-label">Personas</span>
                <div className="despensa-negocio-stepper">
                  <button
                    type="button"
                    className="despensa-negocio-stepper-btn"
                    onClick={() => setPersonas((p) => Math.max(1, p - 1))}
                    aria-label="Menos personas"
                  >
                    <Minus size={15} />
                  </button>
                  <span className="despensa-mono despensa-negocio-stepper-val">
                    {personas}
                  </span>
                  <button
                    type="button"
                    className="despensa-negocio-stepper-btn"
                    onClick={() => setPersonas((p) => Math.min(12, p + 1))}
                    aria-label="Más personas"
                  >
                    <Plus size={15} />
                  </button>
                </div>
              </div>
            </div>

            {/* Horarios */}
            <div className="despensa-negocio-field">
              <span className="despensa-negocio-label">Horario disponible</span>
              <div className="despensa-negocio-slot-grid">
                {(negocio.horariosDisponibles || []).map((slot) => {
                  const active = hora === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      className={`despensa-negocio-slot-btn${active ? " is-active" : ""}`}
                      onClick={() => setHora(slot)}
                    >
                      {formatHora12(slot)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Zona */}
            <div className="despensa-negocio-field">
              <span className="despensa-negocio-label">Zona preferida</span>
              <div className="despensa-negocio-zone-row">
                {(negocio.zonas || []).map((z) => {
                  const active = zona === z;
                  return (
                    <button
                      key={z}
                      type="button"
                      className={`despensa-negocio-zone-btn${active ? " is-active" : ""}`}
                      onClick={() => setZona(z)}
                    >
                      {z}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Resumen del menú si preseleccionó platos */}
            {itemsPreseleccionados.length > 0 && (
              <div className="despensa-negocio-preselect-box">
                <div className="despensa-negocio-preselect-head">
                  <span>Platos seleccionados del menú</span>
                  <strong className="despensa-mono">
                    {formatMoney(totalPreseleccion)}
                  </strong>
                </div>
                <ul className="despensa-negocio-preselect-list">
                  {itemsPreseleccionados.map((item) => (
                    <li key={item.id}>
                      <span>
                        {item.cantidad}× {item.nombre}
                      </span>
                      <span className="despensa-mono">
                        {formatMoney(item.subtotal)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Monto estimado y asignación al presupuesto */}
            <div className="despensa-negocio-budget-card">
              <div className="despensa-negocio-switch-row">
                <div className="despensa-negocio-switch-copy">
                  <div className="despensa-negocio-switch-title">
                    <Wallet size={15} />
                    <span>Asignar a mi presupuesto</span>
                  </div>
                  <div className="despensa-negocio-switch-sub">
                    Suma este monto a tu quincena automáticamente
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={asignarPresupuesto}
                  className={`despensa-negocio-toggle${asignarPresupuesto ? " is-on" : ""}`}
                  onClick={() => setAsignarPresupuesto((v) => !v)}
                >
                  <span className="despensa-negocio-toggle-knob" />
                </button>
              </div>

              <div className="despensa-negocio-form-grid" style={{ marginTop: 10 }}>
                <label className="despensa-negocio-field">
                  <span className="despensa-negocio-label">Monto estimado ($)</span>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={montoPersonalizado}
                    onChange={(e) => {
                      setMontoEditadoManual(true);
                      setMontoPersonalizado(e.target.value);
                    }}
                    className="despensa-negocio-input despensa-mono"
                    placeholder="3700"
                  />
                </label>

                {asignarPresupuesto && (
                  <label className="despensa-negocio-field">
                    <span className="despensa-negocio-label">Categoría</span>
                    <select
                      value={categoria}
                      onChange={(e) => setCategoria(e.target.value)}
                      className="despensa-negocio-input"
                    >
                      {categoriasDisponibles.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {asignarPresupuesto && periodoDestino && montoNumero > 0 && (
                <div className="despensa-negocio-budget-preview">
                  <div className="despensa-negocio-budget-preview-row">
                    <span>Quincena destino</span>
                    <strong className="despensa-mono">{etiquetaPeriodo}</strong>
                  </div>
                  {Number(periodoDestino.year) === Number(presupuestoYear) && (
                    <div className="despensa-negocio-budget-preview-row">
                      <span>En {categoria}</span>
                      <span className="despensa-mono">
                        {formatMoney(celdaActual)} →{" "}
                        <strong style={{ color: "var(--sage)" }}>
                          {formatMoney(celdaActual + montoNumero)}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Agregar al calendario */}
            <div className="despensa-negocio-budget-card">
              <div className="despensa-negocio-switch-row">
                <div className="despensa-negocio-switch-copy">
                  <div className="despensa-negocio-switch-title">
                    <Calendar size={15} />
                    <span>Agregar al Calendario</span>
                  </div>
                  <div className="despensa-negocio-switch-sub">
                    Crea recordatorio el {formatFechaBonita(fecha)} a las{" "}
                    {formatHora12(hora)}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={agregarCalendario}
                  className={`despensa-negocio-toggle${agregarCalendario ? " is-on" : ""}`}
                  onClick={() => setAgregarCalendario((v) => !v)}
                >
                  <span className="despensa-negocio-toggle-knob" />
                </button>
              </div>
            </div>

            {/* Notas opcionales */}
            <label className="despensa-negocio-field">
              <span className="despensa-negocio-label">
                Notas para el restaurante (opcional)
              </span>
              <input
                type="text"
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej. Mesa tranquila, aniversario, alergias…"
                className="despensa-negocio-input"
                maxLength={140}
              />
            </label>

            {errorMsg && (
              <div className="despensa-negocio-error" role="alert">
                {errorMsg}
              </div>
            )}
          </div>

          <div className="despensa-negocio-modal-footer">
            <button
              type="button"
              className="despensa-agente-perfil-follow-btn"
              onClick={onClose}
              disabled={guardando}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="despensa-agente-perfil-primary-btn"
              disabled={guardando}
            >
              <CalendarCheck2 size={15} />
              <span>
                {guardando
                  ? "Confirmando…"
                  : asignarPresupuesto && montoNumero > 0
                    ? `Confirmar y asignar ${formatMoney(montoNumero)}`
                    : "Confirmar reserva"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

export default function PerfilNegocio({
  negocioId = "el-nido",
  tabInicial = "menu",
  abrirReservaInicial = false,
  presupuestoAnual = {},
  presupuestoYear = new Date().getFullYear(),
  categoriasGasto = [],
  diasCobro,
  onBack,
  onNavigate,
}) {
  const negocio = NEGOCIOS_PERFILES[negocioId] || NEGOCIOS_PERFILES["el-nido"];
  const muteKey = `negocio:${negocio.id}`;

  const [subTab, setSubTab] = useState(
    tabInicial === "publicaciones" || tabInicial === "reservas"
      ? tabInicial
      : "menu"
  );
  const [categoriaMenu, setCategoriaMenu] = useState("Todos");
  const [seleccionPlatos, setSeleccionPlatos] = useState({});
  const [modalAbierto, setModalAbierto] = useState(Boolean(abrirReservaInicial));
  const [reservas, setReservas] = useState(() => leerReservasNegocios());
  const [reservaReciente, setReservaReciente] = useState(null);
  const [menuOverrides, setMenuOverrides] = useState(() => leerMenuOverridesNegocio(negocio.id));
  const [customPublicaciones, setCustomPublicaciones] = useState(() =>
    leerPublicacionesNegocio(negocio.id)
  );

  const [dismissed] = useState(() => leerSetLocal(FEED_DISMISSED_KEY));
  const [saved, setSaved] = useState(() => leerSetLocal(FEED_SAVED_KEY));
  const [liked, setLiked] = useState(() => leerSetLocal(FEED_LIKED_KEY));
  const [mutedAgents, setMutedAgents] = useState(() =>
    leerSetLocal(FEED_MUTED_AGENTS_KEY)
  );

  // Cargar y escuchar en tiempo real menú, publicaciones y reservas del cliente en Firestore + API
  useEffect(() => {
    let active = true;
    const currentUser = auth.currentUser;
    setMenuOverrides(leerMenuOverridesNegocio(negocio.id));
    setCustomPublicaciones(leerPublicacionesNegocio(negocio.id));

    const mezclarReservasEnEstado = (nuevasLista) => {
      if (!active || !Array.isArray(nuevasLista)) return;
      setReservas((prev) => {
        const otrosNegocios = prev.filter((r) => r.negocioId !== negocio.id);
        const deEsteNegocio = fusionarListasReservas([prev, nuevasLista], negocio.id);
        const merged = [...deEsteNegocio, ...otrosNegocios];
        guardarReservasNegocios(merged);
        return merged;
      });
    };

    // 1. Subir cualquier reserva local previa que todavía no haya llegado al buzón del negocio
    if (currentUser) {
      sincronizarReservasPendientesConNegocio(negocio.id, leerReservasNegocios(), currentUser)
        .then((combinadas) => {
          if (active && combinadas.length > 0) {
            mezclarReservasEnEstado(combinadas);
          }
        })
        .catch(() => {});
    }

    // 2. Escucha en tiempo real de reservas y configuración pública desde Firestore
    const unsubReservas = currentUser
      ? watchReservasClienteEnNegocio(negocio.id, currentUser, (remotas) => {
          mezclarReservasEnEstado(remotas);
        })
      : () => {};

    const unsubConfig = watchConfigPublicaNegocio(negocio.id, null, ({ menuOverrides: m, customPublicaciones: p }) => {
      if (!active) return;
      if (m) {
        setMenuOverrides(m);
        guardarMenuOverridesNegocio(negocio.id, m);
      }
      if (Array.isArray(p)) {
        setCustomPublicaciones(p);
        guardarPublicacionesNegocio(negocio.id, p);
      }
    });

    // 3. Respaldo con Express API cuando esté disponible
    async function cargarDatosEnVivo() {
      try {
        const pubResp = await fetch(`/api/negocios/${encodeURIComponent(negocio.id)}/public`, {
          cache: "no-store",
        });
        const isJson = (pubResp.headers.get("content-type") || "").toLowerCase().includes("application/json");
        const pubData = isJson ? await pubResp.json().catch(() => ({})) : {};
        if (active && pubResp.ok && pubData?.ok) {
          if (pubData.menuOverrides) {
            setMenuOverrides(pubData.menuOverrides);
            guardarMenuOverridesNegocio(negocio.id, pubData.menuOverrides);
          }
          if (Array.isArray(pubData.customPublicaciones) && pubData.customPublicaciones.length > 0) {
            setCustomPublicaciones(pubData.customPublicaciones);
            guardarPublicacionesNegocio(negocio.id, pubData.customPublicaciones);
          }
        }
      } catch {}

      try {
        if (!currentUser) return;
        const idToken = await currentUser.getIdToken();
        const resResp = await fetch(`/api/negocios/${encodeURIComponent(negocio.id)}/mis-reservas`, {
          headers: { Authorization: `Bearer ${idToken}` },
          cache: "no-store",
        });
        const isJson = (resResp.headers.get("content-type") || "").toLowerCase().includes("application/json");
        const resData = isJson ? await resResp.json().catch(() => ({})) : {};
        if (active && resResp.ok && resData?.ok && Array.isArray(resData.reservas)) {
          mezclarReservasEnEstado(resData.reservas);
        }
      } catch {}
    }
    cargarDatosEnVivo();

    const onStorage = (e) => {
      if (!active) return;
      if (!e.key || e.key === RESERVAS_NEGOCIOS_KEY) {
        setReservas(leerReservasNegocios());
      }
      if (!e.key || e.key === `${MENU_OVERRIDES_NEGOCIO_PREFIX}${negocio.id}`) {
        setMenuOverrides(leerMenuOverridesNegocio(negocio.id));
      }
      if (!e.key || e.key === `${PUBS_NEGOCIO_PREFIX}${negocio.id}`) {
        setCustomPublicaciones(leerPublicacionesNegocio(negocio.id));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      unsubReservas();
      unsubConfig();
      window.removeEventListener("storage", onStorage);
    };
  }, [negocio.id]);

  useEffect(() => {
    setSubTab(
      tabInicial === "publicaciones" || tabInicial === "reservas"
        ? tabInicial
        : "menu"
    );
  }, [tabInicial, negocioId]);

  useEffect(() => {
    if (abrirReservaInicial) {
      setModalAbierto(true);
    }
  }, [abrirReservaInicial, negocioId]);

  const siguiendo = !mutedAgents.has(muteKey);

  const toggleSeguir = () => {
    setMutedAgents((prev) => {
      const next = new Set(prev);
      if (next.has(muteKey)) next.delete(muteKey);
      else next.add(muteKey);
      guardarSetLocal(FEED_MUTED_AGENTS_KEY, next);
      return next;
    });
  };

  const toggleSaved = (id) => {
    setSaved((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      guardarSetLocal(FEED_SAVED_KEY, next);
      return next;
    });
  };

  const toggleLiked = (id) => {
    setLiked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      guardarSetLocal(FEED_LIKED_KEY, next);
      return next;
    });
  };

  const menuVivo = useMemo(
    () => aplicarMenuOverrides(negocio.menu || [], menuOverrides),
    [negocio.menu, menuOverrides]
  );

  const categoriasMenu = useMemo(() => {
    const orden = ["Entradas", "Platos fuertes", "Brunch", "Postres", "Bebidas"];
    const presentes = Array.from(
      new Set(menuVivo.map((item) => item.categoria))
    );
    presentes.sort((a, b) => {
      const ia = orden.indexOf(a);
      const ib = orden.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
    return ["Todos", ...presentes];
  }, [menuVivo]);

  const menuPorId = useMemo(() => {
    const map = {};
    for (const item of menuVivo) {
      map[item.id] = item;
    }
    return map;
  }, [menuVivo]);

  const platosFiltrados = useMemo(() => {
    if (categoriaMenu === "Todos") return menuVivo;
    return menuVivo.filter((p) => p.categoria === categoriaMenu);
  }, [menuVivo, categoriaMenu]);

  const platosDestacados = useMemo(
    () => platosFiltrados.filter((p) => p.imagen),
    [platosFiltrados]
  );

  const platosLista = useMemo(
    () => platosFiltrados.filter((p) => !p.imagen),
    [platosFiltrados]
  );

  const cambiarCantidadPlato = (platoId, delta) => {
    setSeleccionPlatos((prev) => {
      const actual = prev[platoId] || 0;
      const siguiente = Math.max(0, Math.min(12, actual + delta));
      const next = { ...prev };
      if (siguiente === 0) delete next[platoId];
      else next[platoId] = siguiente;
      return next;
    });
  };

  const resumenSeleccion = useMemo(() => {
    let unidades = 0;
    let total = 0;
    for (const [id, qty] of Object.entries(seleccionPlatos)) {
      if (qty > 0 && menuPorId[id]) {
        unidades += qty;
        total += menuPorId[id].precio * qty;
      }
    }
    return { unidades, total };
  }, [seleccionPlatos, menuPorId]);

  const reservasNegocio = useMemo(
    () => reservas.filter((r) => r.negocioId === negocio.id),
    [reservas, negocio.id]
  );

  const handleReservaConfirmada = (nuevaReserva) => {
    setReservas((prev) => {
      const next = [nuevaReserva, ...prev];
      guardarReservasNegocios(next);
      return next;
    });
    setSeleccionPlatos({});
    setModalAbierto(false);
    setReservaReciente(nuevaReserva);
    setSubTab("reservas");
  };

  const eliminarReserva = (reservaId) => {
    setReservas((prev) => {
      const next = prev.filter((r) => r.id !== reservaId);
      guardarReservasNegocios(next);
      return next;
    });
    if (reservaReciente?.id === reservaId) {
      setReservaReciente(null);
    }
    const currentUser = auth.currentUser;
    eliminarReservaNegocioEnNube(negocio.id, reservaId, currentUser).catch(() => {});
    if (currentUser) {
      currentUser
        .getIdToken()
        .then((idToken) =>
          fetch(
            `/api/negocios/${encodeURIComponent(negocio.id)}/mis-reservas/${encodeURIComponent(reservaId)}`,
            {
              method: "DELETE",
              headers: { Authorization: `Bearer ${idToken}` },
            }
          )
        )
        .catch(() => {});
    }
  };

  const publicacionesNegocio = useMemo(
    () =>
      [...customPublicaciones, ...(negocio.publicaciones || [])].map((post) => ({
        ...post,
        autorTipo: "negocio",
        negocioId: negocio.id,
      })),
    [negocio, customPublicaciones]
  );

  const activeTabIndex = subTab === "menu" ? 0 : subTab === "publicaciones" ? 1 : 2;

  return (
    <div className="despensa-agente-perfil-layout">
      <div className="despensa-agente-perfil-main">
        {/* Barra superior de regreso */}
        <div className="despensa-agente-perfil-topbar">
          <button
            type="button"
            className="despensa-agente-perfil-back-btn"
            onClick={() => (onBack ? onBack() : onNavigate?.("inicio"))}
          >
            <ArrowLeft size={16} />
            <span>Volver</span>
          </button>
          <span className="despensa-agente-perfil-topbar-meta">
            <span>{negocio.handle}</span>
            <span aria-hidden="true">·</span>
            <span>{negocio.categoria}</span>
          </span>
        </div>

        {/* Hero del negocio: foto de portada + foto de perfil real */}
        <section
          className="despensa-agente-perfil-hero despensa-negocio-hero"
          aria-label={`Perfil de ${negocio.nombre}`}
        >
          <div className="despensa-negocio-cover-wrap">
            <img
              src={negocio.fotoPortada}
              alt={`Ambiente de ${negocio.nombre}`}
              className="despensa-negocio-cover-img"
            />
          </div>

          <div className="despensa-agente-perfil-hero-body">
            <div className="despensa-agente-perfil-avatar-row despensa-negocio-avatar-row">
              <div className="despensa-negocio-photo-frame">
                <img
                  src={negocio.fotoPerfil}
                  alt={`Foto de perfil de ${negocio.nombre}`}
                  className="despensa-negocio-profile-photo"
                />
              </div>

              <div className="despensa-agente-perfil-actions">
                <button
                  type="button"
                  className={`despensa-agente-perfil-follow-btn${siguiendo ? " is-following" : ""}`}
                  onClick={toggleSeguir}
                  aria-pressed={siguiendo}
                >
                  {siguiendo ? <UserCheck size={15} /> : <UserPlus size={15} />}
                  <span>{siguiendo ? "Siguiendo" : "Seguir"}</span>
                </button>

                <button
                  type="button"
                  className="despensa-agente-perfil-primary-btn"
                  onClick={() => setModalAbierto(true)}
                >
                  <CalendarCheck2 size={15} />
                  <span>Reservar mesa</span>
                </button>
              </div>
            </div>

            <div className="despensa-agente-perfil-identity">
              <div className="despensa-negocio-name-line">
                <h2 className="despensa-tab-font despensa-agente-perfil-name">
                  {negocio.nombre}
                </h2>
                <BadgeCheck
                  size={18}
                  className="despensa-feed-verified-icon"
                  aria-label="Negocio verificado"
                />
              </div>
              <div className="despensa-agente-perfil-sub">
                <span>{negocio.categoria}</span>
                <span aria-hidden="true">·</span>
                <span>{negocio.subcategoria}</span>
                <span aria-hidden="true">·</span>
                <span>{negocio.ubicacion}</span>
              </div>
            </div>

            <p className="despensa-agente-perfil-bio">{negocio.descripcion}</p>

            <div className="despensa-negocio-meta-grid">
              <div className="despensa-negocio-meta-item">
                <Clock size={14} />
                <span>{negocio.horario}</span>
              </div>
              <div className="despensa-negocio-meta-item">
                <MapPin size={14} />
                <span>{negocio.direccion}</span>
              </div>
            </div>

            <div className="despensa-agente-perfil-stats">
              <span className="despensa-agente-perfil-stat">
                <strong className="despensa-mono">
                  {(negocio.menu || []).length}
                </strong>{" "}
                platos en menú
              </span>
              <span aria-hidden="true">·</span>
              <span className="despensa-agente-perfil-stat">
                Ticket prom.{" "}
                <strong className="despensa-mono">
                  {formatMoney(negocio.ticketPromedio)}
                </strong>
              </span>
              {reservasNegocio.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="despensa-agente-perfil-stat">
                    <strong className="despensa-mono">
                      {reservasNegocio.length}
                    </strong>{" "}
                    {reservasNegocio.length === 1 ? "reserva" : "reservas"}
                  </span>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Banner de confirmación tras reservar */}
        {reservaReciente && (
          <div className="despensa-negocio-confirm-banner" role="status">
            <div className="despensa-negocio-confirm-head">
              <div className="despensa-negocio-confirm-title">
                <Check size={16} />
                <span>Reserva confirmada en {negocio.nombre}</span>
              </div>
              <button
                type="button"
                className="despensa-feed-dismiss-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => setReservaReciente(null)}
                aria-label="Cerrar confirmación"
              >
                <X size={15} />
              </button>
            </div>
            <p className="despensa-negocio-confirm-copy">
              {formatFechaBonita(reservaReciente.fecha)} ·{" "}
              {formatHora12(reservaReciente.hora)} · {reservaReciente.personas}{" "}
              {reservaReciente.personas === 1 ? "persona" : "personas"} (
              {reservaReciente.zona}).
              {reservaReciente.asignadoPresupuesto &&
                reservaReciente.presupuestoInfo && (
                  <>
                    {" "}
                    Se asignaron{" "}
                    <strong className="despensa-mono">
                      {formatMoney(reservaReciente.presupuestoInfo.monto)}
                    </strong>{" "}
                    a <strong>{reservaReciente.presupuestoInfo.categoria}</strong> (
                    {reservaReciente.presupuestoInfo.etiquetaPeriodo}).
                  </>
                )}
            </p>
            <div className="despensa-negocio-confirm-actions">
              {reservaReciente.asignadoPresupuesto && onNavigate && (
                <button
                  type="button"
                  className="despensa-feed-cta"
                  onClick={() => onNavigate("presupuesto-mensual")}
                >
                  <span>Ver en Presupuesto</span>
                  <ArrowRight size={14} />
                </button>
              )}
              {reservaReciente.agregadoCalendario && onNavigate && (
                <button
                  type="button"
                  className="despensa-feed-cta"
                  onClick={() => onNavigate("calendario")}
                >
                  <span>Ver en Calendario</span>
                  <ArrowRight size={14} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Pestañas segmentadas (Menú / Publicaciones / Reservas) */}
        <div
          className="despensa-perfil-segmented despensa-negocio-segmented"
          role="tablist"
          aria-label={`Secciones de ${negocio.nombre}`}
        >
          <span
            className="despensa-perfil-seg-thumb despensa-negocio-seg-thumb"
            style={{ transform: `translateX(${activeTabIndex * 100}%)` }}
            aria-hidden="true"
          />
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "menu"}
            className={`despensa-tab-font despensa-perfil-seg-btn${
              subTab === "menu" ? " is-active" : ""
            }`}
            onClick={() => setSubTab("menu")}
          >
            Menú
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "publicaciones"}
            className={`despensa-tab-font despensa-perfil-seg-btn${
              subTab === "publicaciones" ? " is-active" : ""
            }`}
            onClick={() => setSubTab("publicaciones")}
          >
            Publicaciones
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "reservas"}
            className={`despensa-tab-font despensa-perfil-seg-btn${
              subTab === "reservas" ? " is-active" : ""
            }`}
            onClick={() => setSubTab("reservas")}
          >
            Reservas{reservasNegocio.length > 0 ? ` (${reservasNegocio.length})` : ""}
          </button>
        </div>

        {/* PESTAÑA 1: MENÚ */}
        {subTab === "menu" && (
          <div className="despensa-negocio-menu-wrap">
            {/* Filtro de categorías del menú */}
            <div
              className="despensa-negocio-menu-cats"
              role="tablist"
              aria-label="Categorías del menú"
            >
              {categoriasMenu.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={categoriaMenu === cat}
                  className={`despensa-negocio-cat-btn${
                    categoriaMenu === cat ? " is-active" : ""
                  }`}
                  onClick={() => setCategoriaMenu(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Barra de estimado si el usuario preseleccionó platos */}
            {resumenSeleccion.unidades > 0 && (
              <div className="despensa-negocio-estimate-bar">
                <div className="despensa-negocio-estimate-info">
                  <span className="despensa-negocio-estimate-count">
                    {resumenSeleccion.unidades}{" "}
                    {resumenSeleccion.unidades === 1
                      ? "plato estimado"
                      : "platos estimados"}
                  </span>
                  <strong className="despensa-mono despensa-negocio-estimate-total">
                    {formatMoney(resumenSeleccion.total)}
                  </strong>
                </div>
                <div className="despensa-negocio-estimate-actions">
                  <button
                    type="button"
                    className="despensa-negocio-clear-btn"
                    onClick={() => setSeleccionPlatos({})}
                  >
                    Limpiar
                  </button>
                  <button
                    type="button"
                    className="despensa-agente-perfil-primary-btn"
                    onClick={() => setModalAbierto(true)}
                  >
                    <span>Reservar con estimado</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            )}

            {/* Platos con fotografía destacada */}
            {platosDestacados.length > 0 && (
              <div className="despensa-negocio-featured-grid">
                {platosDestacados.map((plato) => {
                  const qty = seleccionPlatos[plato.id] || 0;
                  return (
                    <article
                      key={plato.id}
                      className="despensa-negocio-dish-card"
                    >
                      <div className="despensa-negocio-dish-media">
                        <img
                          src={plato.imagen}
                          alt={plato.nombre}
                          loading="lazy"
                          className="despensa-negocio-dish-img"
                        />
                      </div>
                      <div className="despensa-negocio-dish-body">
                        <div className="despensa-negocio-dish-cat">
                          {plato.categoria}
                        </div>
                        <h3 className="despensa-tab-font despensa-negocio-dish-title">
                          {plato.nombre}
                        </h3>
                        <p className="despensa-negocio-dish-desc">
                          {plato.descripcion}
                        </p>
                        <div className="despensa-negocio-dish-foot">
                          <span className="despensa-mono despensa-negocio-dish-price">
                            {formatMoney(plato.precio)}
                          </span>
                          {plato.disponible === false ? (
                            <span className="despensa-biz-menu-soldout">Agotado</span>
                          ) : qty === 0 ? (
                            <button
                              type="button"
                              className="despensa-negocio-add-btn"
                              onClick={() => cambiarCantidadPlato(plato.id, 1)}
                            >
                              <Plus size={14} />
                              <span>Estimar</span>
                            </button>
                          ) : (
                            <div className="despensa-negocio-qty-ctrl">
                              <button
                                type="button"
                                className="despensa-negocio-qty-btn"
                                onClick={() => cambiarCantidadPlato(plato.id, -1)}
                                aria-label={`Quitar ${plato.nombre}`}
                              >
                                <Minus size={13} />
                              </button>
                              <span className="despensa-mono despensa-negocio-qty-val">
                                {qty}
                              </span>
                              <button
                                type="button"
                                className="despensa-negocio-qty-btn"
                                onClick={() => cambiarCantidadPlato(plato.id, 1)}
                                aria-label={`Agregar otro ${plato.nombre}`}
                              >
                                <Plus size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Carta completa (filas limpias) */}
            {platosLista.length > 0 && (
              <section className="despensa-agente-perfil-card">
                <h3 className="despensa-tab-font despensa-agente-perfil-section-title">
                  {categoriaMenu === "Todos" ? "Más en la carta" : categoriaMenu}
                </h3>
                <div className="despensa-negocio-menu-list">
                  {platosLista.map((plato) => {
                    const qty = seleccionPlatos[plato.id] || 0;
                    return (
                      <div key={plato.id} className="despensa-negocio-menu-row">
                        <div className="despensa-negocio-menu-row-info">
                          <div className="despensa-negocio-menu-row-head">
                            <span className="despensa-negocio-menu-row-name">
                              {plato.nombre}
                            </span>
                            <span className="despensa-mono despensa-negocio-menu-row-price">
                              {formatMoney(plato.precio)}
                            </span>
                          </div>
                          <p className="despensa-negocio-menu-row-desc">
                            {plato.descripcion}
                          </p>
                        </div>

                        {plato.disponible === false ? (
                          <span className="despensa-biz-menu-soldout">Agotado</span>
                        ) : qty === 0 ? (
                          <button
                            type="button"
                            className="despensa-negocio-add-icon-btn"
                            onClick={() => cambiarCantidadPlato(plato.id, 1)}
                            aria-label={`Agregar ${plato.nombre} al estimado`}
                            title="Sumar al estimado de presupuesto"
                          >
                            <Plus size={15} />
                          </button>
                        ) : (
                          <div className="despensa-negocio-qty-ctrl">
                            <button
                              type="button"
                              className="despensa-negocio-qty-btn"
                              onClick={() => cambiarCantidadPlato(plato.id, -1)}
                              aria-label={`Quitar ${plato.nombre}`}
                            >
                              <Minus size={13} />
                            </button>
                            <span className="despensa-mono despensa-negocio-qty-val">
                              {qty}
                            </span>
                            <button
                              type="button"
                              className="despensa-negocio-qty-btn"
                              onClick={() => cambiarCantidadPlato(plato.id, 1)}
                              aria-label={`Agregar otro ${plato.nombre}`}
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* PESTAÑA 2: PUBLICACIONES DEL NEGOCIO */}
        {subTab === "publicaciones" && (
          <div className="despensa-feed-stream">
            {publicacionesNegocio.map((post) => (
              <FeedPostCard
                key={post.id}
                post={post}
                negocio={negocio}
                isLiked={liked.has(post.id)}
                isSaved={saved.has(post.id)}
                fueVista={dismissed.has(post.id)}
                canDismiss={false}
                showAuthorLinks={false}
                onToggleLike={() => toggleLiked(post.id)}
                onToggleSave={() => toggleSaved(post.id)}
                onNavigate={onNavigate}
                onOpenBusinessProfile={(_, opts) => {
                  if (opts?.abrirReserva) setModalAbierto(true);
                  else if (opts?.tabInicial) setSubTab(opts.tabInicial);
                }}
              />
            ))}
          </div>
        )}

        {/* PESTAÑA 3: RESERVAS E INFORMACIÓN */}
        {subTab === "reservas" && (
          <div className="despensa-agente-perfil-about-stack">
            <section className="despensa-agente-perfil-card">
              <div className="despensa-negocio-section-head">
                <h3 className="despensa-tab-font despensa-agente-perfil-section-title">
                  Mis reservas en {negocio.nombre}
                </h3>
                <button
                  type="button"
                  className="despensa-negocio-add-btn"
                  onClick={() => setModalAbierto(true)}
                >
                  <Plus size={14} />
                  <span>Nueva reserva</span>
                </button>
              </div>

              {reservasNegocio.length === 0 ? (
                <div className="despensa-negocio-empty-bookings">
                  <p>
                    Todavía no tienes reservas registradas en {negocio.nombre}.
                    Puedes elegir fecha, hora y asignar tu consumo estimado al
                    presupuesto en un paso.
                  </p>
                </div>
              ) : (
                <div className="despensa-negocio-bookings-list">
                  {reservasNegocio.map((res) => (
                    <div key={res.id} className="despensa-negocio-booking-row">
                      <div className="despensa-negocio-booking-top">
                        <div className="despensa-negocio-booking-date">
                          <strong>{formatFechaBonita(res.fecha)}</strong>
                          <span>
                            {formatHora12(res.hora)} · {res.personas}{" "}
                            {res.personas === 1 ? "persona" : "personas"} ·{" "}
                            {res.zona}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="despensa-negocio-delete-btn"
                          onClick={() => eliminarReserva(res.id)}
                          aria-label="Eliminar reserva del historial"
                          title="Quitar del historial"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      {res.platos && res.platos.length > 0 && (
                        <div className="despensa-negocio-booking-dishes">
                          {res.platos
                            .map((p) => `${p.cantidad}× ${p.nombre}`)
                            .join(" · ")}
                        </div>
                      )}

                      <div className="despensa-negocio-booking-meta">
                        <span
                          className={`despensa-biz-status ${
                            res.estado === "Confirmada" || res.estado === "Completada"
                              ? "is-ok"
                              : res.estado === "En mesa"
                                ? "is-active"
                                : res.estado === "Cancelada"
                                  ? "is-cancelled"
                                  : "is-pending"
                          }`}
                        >
                          {res.estado || "Pendiente"}
                        </span>
                        {res.montoEstimado > 0 && (
                          <span className="despensa-mono despensa-negocio-booking-amount">
                            Estimado: {formatMoney(res.montoEstimado)}
                          </span>
                        )}
                        {res.asignadoPresupuesto && res.presupuestoInfo && (
                          <span className="despensa-negocio-booking-sync">
                            <Wallet size={12} />
                            <span>
                              Presupuesto: {res.presupuestoInfo.categoria} (
                              {res.presupuestoInfo.etiquetaPeriodo})
                            </span>
                          </span>
                        )}
                      </div>

                      {res.respuestaNegocio && (
                        <div className="despensa-biz-client-reply">
                          <strong>{negocio.nombre}:</strong> {res.respuestaNegocio}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Información del local */}
            <section className="despensa-agente-perfil-card">
              <h3 className="despensa-tab-font despensa-agente-perfil-section-title">
                Información del restaurante
              </h3>
              <div className="despensa-negocio-info-list">
                <div className="despensa-negocio-info-row">
                  <MapPin size={15} />
                  <span>{negocio.direccion}</span>
                </div>
                <div className="despensa-negocio-info-row">
                  <Clock size={15} />
                  <span>{negocio.horario}</span>
                </div>
                <div className="despensa-negocio-info-row">
                  <Phone size={15} />
                  <span className="despensa-mono">{negocio.telefono}</span>
                </div>
                <div className="despensa-negocio-info-row">
                  <Users size={15} />
                  <span>Zonas: {(negocio.zonas || []).join(", ")}</span>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Rail derecho en escritorio */}
      <aside className="despensa-feed-rail" aria-label={`Acciones en ${negocio.nombre}`}>
        <div className="despensa-feed-rail-card despensa-negocio-rail-cta">
          <div className="despensa-tab-font despensa-feed-rail-title">
            Planifica tu visita
          </div>
          <p className="despensa-negocio-rail-copy">
            Reserva tu mesa en {negocio.nombre} y aparta el monto estimado directo
            en tu presupuesto quincenal.
          </p>
          {resumenSeleccion.unidades > 0 && (
            <div className="despensa-negocio-rail-estimate">
              <span>
                {resumenSeleccion.unidades}{" "}
                {resumenSeleccion.unidades === 1 ? "plato" : "platos"}
              </span>
              <strong className="despensa-mono">
                {formatMoney(resumenSeleccion.total)}
              </strong>
            </div>
          )}
          <button
            type="button"
            className="despensa-agente-perfil-primary-btn"
            style={{ width: "100%" }}
            onClick={() => setModalAbierto(true)}
          >
            <CalendarCheck2 size={15} />
            <span>Reservar mesa</span>
          </button>
        </div>

        <div className="despensa-feed-rail-card">
          <div className="despensa-tab-font despensa-feed-rail-title">
            Detalles
          </div>
          <div className="despensa-negocio-info-list">
            <div className="despensa-negocio-info-row">
              <UtensilsCrossed size={14} />
              <span>{negocio.subcategoria}</span>
            </div>
            <div className="despensa-negocio-info-row">
              <Clock size={14} />
              <span>{negocio.horario}</span>
            </div>
            <div className="despensa-negocio-info-row">
              <MapPin size={14} />
              <span>{negocio.ubicacion}</span>
            </div>
          </div>
        </div>

        {onNavigate && (
          <div className="despensa-feed-rail-card despensa-feed-rail-links">
            <button
              type="button"
              className="despensa-feed-rail-link"
              onClick={() => onNavigate("presupuesto-mensual")}
            >
              <span>Ver mi Presupuesto</span>
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              className="despensa-feed-rail-link"
              onClick={() => onNavigate("calendario")}
            >
              <span>Ver mi Calendario</span>
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              className="despensa-feed-rail-link"
              onClick={() => onNavigate("inicio")}
            >
              <span>Volver al feed de Inicio</span>
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </aside>

      {modalAbierto && (
        <ModalReservaNegocio
          negocio={negocio}
          seleccionPlatos={seleccionPlatos}
          menuPorId={menuPorId}
          presupuestoAnual={presupuestoAnual}
          presupuestoYear={presupuestoYear}
          categoriasGasto={categoriasGasto}
          diasCobro={diasCobro}
          onClose={() => setModalAbierto(false)}
          onConfirm={handleReservaConfirmada}
        />
      )}
    </div>
  );
}
