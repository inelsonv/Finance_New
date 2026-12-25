import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Map as MapIcon,
  MapPin,
  Navigation,
  Pencil,
  Check,
  Plus,
  Trash2,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ArrowUp,
  ArrowDown,
  Footprints,
  Play,
  Square,
  Compass,
  Tag,
  AlertTriangle,
  X,
} from "lucide-react";
import {
  VIEWBOX_W,
  VIEWBOX_H,
  ZONAS_DEFAULT_SUPERMERCADO,
  centroDeZona,
  encontrarZonaEnPunto,
  sugerirZonaPorCategoria,
  proyectarRecorridoCaminado,
} from "../lib/mapaSupermercado";
import {
  solicitarPermisosSensores,
  crearRastreadorCaminata,
} from "../lib/pdrSensor";

export default function MapaSupermercado({
  tiendaNombre = "Supermercado",
  mapa,
  ruta,
  zonaFiltradaId = null,
  onSelectZonaFiltro,
  productoParaUbicar = null,
  onCancelarUbicar,
  onGuardarUbicacionProducto,
  onGuardarPlano,
  onGuardarTrazoCaminado,
  onEstadoCaminataChange,
  ordenarPorRuta = true,
  onToggleOrdenarPorRuta,
}) {
  const tieneTrazoGuardado = Array.isArray(mapa?.trazoCaminado) && mapa.trazoCaminado.length > 1;
  const [modoMapa, setModoMapa] = useState("caminata"); // "caminata" | "plano"
  const [expandido, setExpandido] = useState(true);
  const [editandoPlano, setEditandoPlano] = useState(false);
  const [zonasDraft, setZonasDraft] = useState([]);
  const [zonaEditId, setZonaEditId] = useState(null);
  const [estanteNota, setEstanteNota] = useState("");
  const [guardandoPlano, setGuardandoPlano] = useState(false);

  // Estado del rastreador caminando (sensores del celular)
  const [grabando, setGrabando] = useState(false);
  const [snap90, setSnap90] = useState(true);
  const [errorSensor, setErrorSensor] = useState("");
  const [avisoSensor, setAvisoSensor] = useState("");
  const [sensorDetectado, setSensorDetectado] = useState(false);
  const [estadoCaminata, setEstadoCaminata] = useState({
    mx: 0,
    my: 0,
    pasos: 0,
    distanciaM: 0,
    headingDeg: 0,
    trazo: [],
  });
  const [etiquetasLocales, setEtiquetasLocales] = useState([]);
  const [agregandoEtiqueta, setAgregandoEtiqueta] = useState(false);
  const [textoEtiqueta, setTextoEtiqueta] = useState("");
  const [guardandoTrazo, setGuardandoTrazo] = useState(false);

  const trackerRef = useRef(null);
  const svgRef = useRef(null);
  const dragRef = useRef(null);

  // Sincronizar etiquetas guardadas cuando carga el mapa de Firestore
  useEffect(() => {
    if (!grabando) {
      setEtiquetasLocales(mapa?.etiquetasCaminadas || []);
      if (tieneTrazoGuardado && estadoCaminata.trazo.length === 0) {
        const ultimo = mapa.trazoCaminado[mapa.trazoCaminado.length - 1];
        setEstadoCaminata((prev) => ({
          ...prev,
          mx: ultimo?.mx || 0,
          my: ultimo?.my || 0,
          trazo: mapa.trazoCaminado,
        }));
      }
    }
  }, [mapa?.trazoCaminado, mapa?.etiquetasCaminadas, grabando, tieneTrazoGuardado]);

  // Limpiar sensores al desmontar
  useEffect(() => {
    return () => {
      if (trackerRef.current) {
        trackerRef.current.detener();
        trackerRef.current = null;
      }
    };
  }, []);

  // Notificar al checklist padre el estado vivo de caminata para auto-pin al marcar productos
  useEffect(() => {
    if (typeof onEstadoCaminataChange === "function") {
      onEstadoCaminataChange({
        grabando,
        mx: estadoCaminata.mx,
        my: estadoCaminata.my,
        pasos: estadoCaminata.pasos,
        headingDeg: estadoCaminata.headingDeg,
      });
    }
  }, [grabando, estadoCaminata.mx, estadoCaminata.my, estadoCaminata.pasos, estadoCaminata.headingDeg, onEstadoCaminataChange]);

  const iniciarGrabacionCaminata = async (continuar = false) => {
    setErrorSensor("");
    setAvisoSensor("");
    setModoMapa("caminata");
    setExpandido(true);
    setEditandoPlano(false);

    const permiso = await solicitarPermisosSensores();
    if (!permiso.ok) {
      setErrorSensor(permiso.error || "No se pudo activar el sensor.");
      return;
    }
    if (permiso.aviso) {
      setAvisoSensor(permiso.aviso);
    }

    if (trackerRef.current) {
      trackerRef.current.detener();
    }

    const trazoPrev = continuar
      ? estadoCaminata.trazo.length > 0
        ? estadoCaminata.trazo
        : mapa?.trazoCaminado || []
      : [];
    const posIni =
      continuar && trazoPrev.length > 0
        ? trazoPrev[trazoPrev.length - 1]
        : { mx: 0, my: 0 };

    const tracker = crearRastreadorCaminata({
      snap90,
      posicionInicial: posIni,
      trazoInicial: continuar && trazoPrev.length > 0 ? trazoPrev : [{ mx: 0, my: 0 }],
      onUpdate: (st) => {
        setEstadoCaminata(st);
      },
      onSensorStatus: (info) => {
        if (info.movimiento || info.orientacion) {
          setSensorDetectado(true);
        }
      },
    });
    trackerRef.current = tracker;
    setGrabando(true);
    await tracker.iniciar();
  };

  const detenerYGuardarCaminata = async () => {
    const trazoFinal =
      trackerRef.current?.getEstado()?.trazo || estadoCaminata.trazo || [];
    if (trackerRef.current) {
      trackerRef.current.detener();
      trackerRef.current = null;
    }
    setGrabando(false);
    setAgregandoEtiqueta(false);

    if (onGuardarTrazoCaminado && trazoFinal.length > 0) {
      setGuardandoTrazo(true);
      try {
        await onGuardarTrazoCaminado({
          trazoCaminado: trazoFinal,
          etiquetasCaminadas: etiquetasLocales,
        });
      } finally {
        setGuardandoTrazo(false);
      }
    }
  };

  const reiniciarRecorrido = () => {
    if (trackerRef.current) {
      trackerRef.current.reiniciarTrazo();
    } else {
      setEstadoCaminata({
        mx: 0,
        my: 0,
        pasos: 0,
        distanciaM: 0,
        headingDeg: 0,
        trazo: [{ mx: 0, my: 0 }],
      });
    }
    setEtiquetasLocales([]);
  };

  const agregarEtiquetaEnPosicion = async (e) => {
    e.preventDefault();
    const nombre = textoEtiqueta.trim();
    if (!nombre) return;
    const nueva = {
      id: `etq-${Date.now().toString(36).slice(-4)}`,
      nombre: nombre.slice(0, 36),
      mx: estadoCaminata.mx,
      my: estadoCaminata.my,
    };
    const next = [...etiquetasLocales, nueva];
    setEtiquetasLocales(next);
    setTextoEtiqueta("");
    setAgregandoEtiqueta(false);

    if (onGuardarTrazoCaminado) {
      const trazoActual =
        trackerRef.current?.getEstado()?.trazo ||
        estadoCaminata.trazo ||
        mapa?.trazoCaminado ||
        [];
      await onGuardarTrazoCaminado({
        trazoCaminado: trazoActual,
        etiquetasCaminadas: next,
      });
    }
  };

  // =========================================================================
  // DATOS PARA VISTA "CAMINATA" (TRAZO REAL EN METROS)
  // =========================================================================
  const trazoVisible = useMemo(() => {
    if (grabando && estadoCaminata.trazo.length > 0) return estadoCaminata.trazo;
    if (estadoCaminata.trazo.length > 1) return estadoCaminata.trazo;
    if (Array.isArray(mapa?.trazoCaminado) && mapa.trazoCaminado.length > 0) {
      return mapa.trazoCaminado;
    }
    return [{ mx: 0, my: 0 }];
  }, [grabando, estadoCaminata.trazo, mapa?.trazoCaminado]);

  const pinesCaminados = useMemo(() => {
    return (ruta?.ordenados || [])
      .filter(
        (e) =>
          Number.isFinite(Number(e.ubicacion?.mx)) &&
          Number.isFinite(Number(e.ubicacion?.my))
      )
      .map((e, idx) => ({
        ...e,
        mx: Number(e.ubicacion.mx),
        my: Number(e.ubicacion.my),
        ordenPin: idx + 1,
      }));
  }, [ruta]);

  const proyeccion = useMemo(
    () =>
      proyectarRecorridoCaminado({
        trazo: trazoVisible,
        etiquetas: etiquetasLocales,
        pines: pinesCaminados,
        posicionActual: grabando ? { mx: estadoCaminata.mx, my: estadoCaminata.my } : null,
      }),
    [trazoVisible, etiquetasLocales, pinesCaminados, grabando, estadoCaminata.mx, estadoCaminata.my]
  );

  const polylineCaminata = useMemo(() => {
    if (trazoVisible.length < 2) return "";
    return trazoVisible
      .map((p) => {
        const pt = proyeccion.toSvg(p.mx, p.my);
        return `${pt.x},${pt.y}`;
      })
      .join(" ");
  }, [trazoVisible, proyeccion]);

  const entradaSvg = useMemo(() => proyeccion.toSvg(0, 0), [proyeccion]);
  const posActualSvg = useMemo(
    () => proyeccion.toSvg(estadoCaminata.mx, estadoCaminata.my),
    [proyeccion, estadoCaminata.mx, estadoCaminata.my]
  );

  // =========================================================================
  // DATOS PARA VISTA "PLANO" (PASILLOS EDITABLES)
  // =========================================================================
  const zonasActivas = editandoPlano
    ? zonasDraft
    : mapa?.zonas || ZONAS_DEFAULT_SUPERMERCADO;

  const zonasComprables = useMemo(
    () =>
      [...zonasActivas]
        .filter((z) => z.tipo !== "entrada" && z.tipo !== "cajas")
        .sort((a, b) => a.orden - b.orden),
    [zonasActivas]
  );

  useEffect(() => {
    if (productoParaUbicar) {
      setExpandido(true);
      setEditandoPlano(false);
      setModoMapa("plano");
      setEstanteNota(productoParaUbicar.estante || "");
    }
  }, [productoParaUbicar]);

  const zonaSugerida = useMemo(() => {
    if (!productoParaUbicar?.categoria) return null;
    return sugerirZonaPorCategoria(zonasActivas, productoParaUbicar.categoria);
  }, [productoParaUbicar, zonasActivas]);

  const paradasPorZonaId = useMemo(() => {
    const map = new Map();
    for (const p of ruta?.paradas || []) {
      map.set(p.zona.id, p);
    }
    return map;
  }, [ruta]);

  const iniciarEdicionPlano = () => {
    const copia = (mapa?.zonas || ZONAS_DEFAULT_SUPERMERCADO).map((z) => ({ ...z }));
    setZonasDraft(copia);
    setZonaEditId(copia.find((z) => z.tipo === "pasillo")?.id || copia[0]?.id || null);
    setModoMapa("plano");
    setEditandoPlano(true);
    setExpandido(true);
    if (onCancelarUbicar) onCancelarUbicar();
  };

  const cancelarEdicionPlano = () => {
    setEditandoPlano(false);
    setZonaEditId(null);
  };

  const confirmarGuardarPlano = async () => {
    if (!onGuardarPlano) return;
    setGuardandoPlano(true);
    try {
      await onGuardarPlano(zonasDraft);
      setEditandoPlano(false);
      setZonaEditId(null);
    } finally {
      setGuardandoPlano(false);
    }
  };

  const agregarPasillo = () => {
    const count = zonasDraft.filter((z) => z.tipo === "pasillo").length + 1;
    const maxOrden = Math.max(
      1,
      ...zonasDraft.filter((z) => z.tipo !== "cajas").map((z) => z.orden || 0)
    );
    const id = `pasillo-${Date.now().toString(36).slice(-4)}`;
    const nuevo = {
      id,
      nombre: `Pasillo ${count}`,
      corta: `P${count}`,
      tipo: "pasillo",
      orden: maxOrden + 1,
      x: 42,
      y: 22,
      w: 11,
      h: 30,
    };
    const next = zonasDraft.map((z) =>
      z.tipo === "cajas" ? { ...z, orden: maxOrden + 2 } : z
    );
    next.push(nuevo);
    setZonasDraft(next);
    setZonaEditId(id);
  };

  const eliminarZonaDraft = (id) => {
    const z = zonasDraft.find((item) => item.id === id);
    if (!z || z.tipo === "entrada" || z.tipo === "cajas") return;
    setZonasDraft((prev) => prev.filter((item) => item.id !== id));
    setZonaEditId(null);
  };

  const actualizarZonaDraft = (id, patch) => {
    setZonasDraft((prev) =>
      prev.map((z) => {
        if (z.id !== id) return z;
        const merged = { ...z, ...patch };
        merged.w = Math.max(6, Math.min(VIEWBOX_W - 4, Number(merged.w) || 10));
        merged.h = Math.max(6, Math.min(VIEWBOX_H - 4, Number(merged.h) || 10));
        merged.x = Math.max(1, Math.min(VIEWBOX_W - merged.w - 1, Number(merged.x) || 1));
        merged.y = Math.max(1, Math.min(VIEWBOX_H - merged.h - 1, Number(merged.y) || 1));
        return merged;
      })
    );
  };

  const moverOrdenZona = (id, delta) => {
    const ordenadas = [...zonasDraft]
      .filter((z) => z.tipo !== "entrada" && z.tipo !== "cajas")
      .sort((a, b) => a.orden - b.orden);
    const idx = ordenadas.findIndex((z) => z.id === id);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= ordenadas.length) return;
    const temp = ordenadas[idx].orden;
    ordenadas[idx] = { ...ordenadas[idx], orden: ordenadas[targetIdx].orden };
    ordenadas[targetIdx] = { ...ordenadas[targetIdx], orden: temp };
    const mapOrden = new Map(ordenadas.map((z) => [z.id, z.orden]));
    setZonasDraft((prev) =>
      prev.map((z) => (mapOrden.has(z.id) ? { ...z, orden: mapOrden.get(z.id) } : z))
    );
  };

  const restaurarDefault = () => {
    setZonasDraft(ZONAS_DEFAULT_SUPERMERCADO.map((z) => ({ ...z })));
    setZonaEditId("pasillo-1");
  };

  const puntoEnSvg = (clientX, clientY) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = ((clientX - rect.left) / rect.width) * VIEWBOX_W;
    const y = ((clientY - rect.top) / rect.height) * VIEWBOX_H;
    return {
      x: Math.max(1, Math.min(VIEWBOX_W - 1, Math.round(x * 10) / 10)),
      y: Math.max(1, Math.min(VIEWBOX_H - 1, Math.round(y * 10) / 10)),
    };
  };

  const handleSvgClick = (e) => {
    if (editandoPlano) return;
    const pt = puntoEnSvg(e.clientX, e.clientY);
    if (!pt) return;

    if (productoParaUbicar && onGuardarUbicacionProducto) {
      const zonaDetectada = encontrarZonaEnPunto(zonasActivas, pt.x, pt.y);
      if (!zonaDetectada) return;
      onGuardarUbicacionProducto({
        ...productoParaUbicar,
        zonaId: zonaDetectada.id,
        estante: estanteNota,
        x: pt.x,
        y: pt.y,
      });
      return;
    }

    const zonaTocada = encontrarZonaEnPunto(zonasActivas, pt.x, pt.y);
    if (zonaTocada && onSelectZonaFiltro) {
      onSelectZonaFiltro(zonaFiltradaId === zonaTocada.id ? null : zonaTocada.id);
    }
  };

  const handleZonaPointerDown = (e, z) => {
    if (!editandoPlano) return;
    e.stopPropagation();
    const pt = puntoEnSvg(e.clientX, e.clientY);
    if (!pt) return;
    setZonaEditId(z.id);
    dragRef.current = {
      id: z.id,
      offsetX: pt.x - z.x,
      offsetY: pt.y - z.y,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handleSvgPointerMove = (e) => {
    if (!editandoPlano || !dragRef.current) return;
    const pt = puntoEnSvg(e.clientX, e.clientY);
    if (!pt) return;
    const { id, offsetX, offsetY } = dragRef.current;
    actualizarZonaDraft(id, {
      x: Math.round(pt.x - offsetX),
      y: Math.round(pt.y - offsetY),
    });
  };

  const handleSvgPointerUp = () => {
    dragRef.current = null;
  };

  const zonaSeleccionadaEdit = editandoPlano
    ? zonasDraft.find((z) => z.id === zonaEditId) || null
    : null;

  const polylinePointsPlano = useMemo(() => {
    if (editandoPlano || !ruta?.puntosRuta || ruta.puntosRuta.length < 2) return "";
    return ruta.puntosRuta.map((p) => `${p.x},${p.y}`).join(" ");
  }, [ruta, editandoPlano]);

  const totalItems = ruta?.enriquecidos?.length || 0;
  const totalUbicados = Math.max(ruta?.mapeadosCount || 0, pinesCaminados.length);

  return (
    <div className="mb-4 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--card)]">
      {/* Encabezado compacto del mapa indoor */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line-soft)] px-3.5 py-2.5">
        <button
          type="button"
          onClick={() => setExpandido((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-2 border-0 bg-transparent p-0 text-left cursor-pointer"
        >
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
            style={{ background: "var(--blue-bg)", color: "var(--blue)" }}
          >
            {modoMapa === "caminata" ? <Footprints size={15} /> : <MapIcon size={15} />}
          </span>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold text-[var(--ink)]">
              Mapa indoor · {tiendaNombre}
            </div>
            <div className="despensa-mono text-[11px] text-[var(--ink-soft)] tabular-nums">
              {grabando
                ? `Trazando · ${estadoCaminata.pasos} pasos · ${estadoCaminata.distanciaM} m`
                : `${totalUbicados} de ${totalItems} ubicados`}
            </div>
          </div>
          <span className="ml-1 shrink-0 text-[var(--ink-soft)]">
            {expandido ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </button>

        {/* Selector de modo: Caminando (sensores) | Plano (pasillos) */}
        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--paper)] p-0.5">
            <button
              type="button"
              onClick={() => {
                setModoMapa("caminata");
                setEditandoPlano(false);
                setExpandido(true);
              }}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border-0 px-2.5 py-1 text-[11.5px] font-semibold whitespace-nowrap cursor-pointer"
              style={{
                background: modoMapa === "caminata" ? "var(--blue)" : "transparent",
                color: modoMapa === "caminata" ? "#fff" : "var(--ink-soft)",
              }}
            >
              <Footprints size={12} />
              <span>Caminando</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setModoMapa("plano");
                setExpandido(true);
              }}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border-0 px-2.5 py-1 text-[11.5px] font-semibold whitespace-nowrap cursor-pointer"
              style={{
                background: modoMapa === "plano" ? "var(--blue)" : "transparent",
                color: modoMapa === "plano" ? "#fff" : "var(--ink-soft)",
              }}
            >
              <MapIcon size={12} />
              <span>Plano</span>
            </button>
          </div>

          {modoMapa === "plano" && !editandoPlano && (
            <button
              type="button"
              onClick={iniciarEdicionPlano}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--line)] bg-transparent px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-soft)] hover:text-[var(--ink)] whitespace-nowrap cursor-pointer"
              title="Editar pasillos"
            >
              <Pencil size={12} />
              <span className="hidden sm:inline">Editar</span>
            </button>
          )}

          {modoMapa === "plano" && editandoPlano && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={cancelarEdicionPlano}
                className="min-h-[30px] rounded-lg border border-[var(--line)] bg-transparent px-2 py-1 text-[11px] font-medium text-[var(--ink-soft)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={guardandoPlano}
                onClick={confirmarGuardarPlano}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border-0 bg-[var(--blue)] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                <Check size={12} />
                <span>Guardar</span>
              </button>
            </div>
          )}

          {!editandoPlano && (ruta?.mapeadosCount > 0 || ruta?.aprendidosCount > 0) && (
            <button
              type="button"
              onClick={() => onToggleOrdenarPorRuta && onToggleOrdenarPorRuta(!ordenarPorRuta)}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer"
              style={{
                borderColor: ordenarPorRuta ? "var(--blue)" : "var(--line)",
                background: ordenarPorRuta ? "var(--blue-bg)" : "transparent",
                color: ordenarPorRuta ? "var(--blue)" : "var(--ink-soft)",
              }}
              title="Ordena tu lista según tu ruta en el supermercado"
            >
              <Navigation size={12} />
              <span>Ruta</span>
            </button>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* MODO 1: TRAZADO CAMINANDO CON SENSORES DEL CELULAR                  */}
      {/* =================================================================== */}
      {expandido && modoMapa === "caminata" && (
        <div className="p-3">
          {/* Barra principal de acción para empezar o detener el trazado */}
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            {!grabando ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => iniciarGrabacionCaminata(false)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border-0 bg-[var(--blue)] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  <Play size={13} />
                  <span>
                    {tieneTrazoGuardado ? "Nuevo trazado" : "Grabar mapa caminando"}
                  </span>
                </button>
                {tieneTrazoGuardado && (
                  <button
                    type="button"
                    onClick={() => iniciarGrabacionCaminata(true)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--blue)] bg-[var(--blue-bg)] px-3 py-2 text-xs font-semibold text-[var(--blue)] cursor-pointer whitespace-nowrap"
                  >
                    <Footprints size={13} />
                    <span>Continuar trazo</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={guardandoTrazo}
                  onClick={detenerYGuardarCaminata}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border-0 bg-[var(--sage)] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <Square size={12} />
                  <span>{guardandoTrazo ? "Guardando…" : "Guardar recorrido"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAgregandoEtiqueta((v) => !v)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer whitespace-nowrap"
                >
                  <Tag size={13} />
                  <span>Etiquetar zona aquí</span>
                </button>
              </div>
            )}

            <div className="despensa-mono flex items-center gap-3 text-[11.5px] text-[var(--ink-soft)] tabular-nums">
              <span>{estadoCaminata.pasos} pasos</span>
              <span>·</span>
              <span>{estadoCaminata.distanciaM} m</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <Compass size={12} />
                {estadoCaminata.headingDeg}°
              </span>
            </div>
          </div>

          {errorSensor && (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-[var(--stamp)] bg-[var(--stamp-bg)] px-3 py-2 text-xs text-[var(--stamp)]">
              <div className="flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{errorSensor}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorSensor("")}
                className="border-0 bg-transparent p-0 text-[var(--stamp)] cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {avisoSensor && !errorSensor && (
            <div className="mb-2.5 rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 py-2 text-[11.5px] text-[var(--ink-soft)]">
              {avisoSensor}
            </div>
          )}

          {grabando && (
            <div
              className="mb-2.5 rounded-lg border px-3 py-2 text-[11.5px] text-[var(--ink)]"
              style={{ borderColor: "var(--blue)", background: "var(--blue-bg)" }}
            >
              Camina normalmente sosteniendo tu celular al frente. Cada vez que marques un producto de tu lista abajo, <strong>se fijará su pin automáticamente</strong> en tu punto actual del mapa.
            </div>
          )}

          {agregandoEtiqueta && (
            <form
              onSubmit={agregarEtiquetaEnPosicion}
              className="mb-2.5 flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--paper)] p-2"
            >
              <input
                type="text"
                autoFocus
                maxLength={36}
                value={textoEtiqueta}
                onChange={(e) => setTextoEtiqueta(e.target.value)}
                placeholder="Ej. Frutas, Pasillo 3, Lácteos, Carnes…"
                className="min-h-[34px] flex-1 rounded-md border border-[var(--line)] bg-[var(--card)] px-2.5 text-xs text-[var(--ink)]"
              />
              <button
                type="submit"
                className="min-h-[34px] rounded-md border-0 bg-[var(--blue)] px-3 text-xs font-semibold text-white cursor-pointer"
              >
                Fijar
              </button>
              <button
                type="button"
                onClick={() => setAgregandoEtiqueta(false)}
                className="flex h-[34px] w-[34px] items-center justify-center rounded-md border border-[var(--line)] bg-transparent text-[var(--ink-soft)] cursor-pointer"
              >
                <X size={14} />
              </button>
            </form>
          )}

          {/* Lienzo SVG del mapa trazado al caminar */}
          <div className="relative overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--paper)]">
            <svg
              viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
              className="block h-auto w-full select-none"
            >
              <defs>
                <pattern
                  id="grid-walk-retail"
                  width="5"
                  height="5"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 5 0 L 0 0 0 5"
                    fill="none"
                    stroke="var(--line-soft)"
                    strokeWidth="0.24"
                  />
                </pattern>
              </defs>
              <rect
                x="0"
                y="0"
                width={VIEWBOX_W}
                height={VIEWBOX_H}
                fill="url(#grid-walk-retail)"
              />

              {/* Corredor suave del recorrido caminado */}
              {polylineCaminata && (
                <>
                  <polyline
                    points={polylineCaminata}
                    fill="none"
                    stroke="var(--blue-bg)"
                    strokeWidth="5.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points={polylineCaminata}
                    fill="none"
                    stroke="var(--blue)"
                    strokeWidth="1.05"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              )}

              {/* Punto de Entrada (0, 0) */}
              <g>
                <circle
                  cx={entradaSvg.x}
                  cy={entradaSvg.y}
                  r="2.2"
                  fill="var(--card)"
                  stroke="var(--blue)"
                  strokeWidth="0.7"
                />
                <text
                  x={entradaSvg.x}
                  y={entradaSvg.y + 5.2}
                  textAnchor="middle"
                  fontSize="2.3"
                  fontWeight="700"
                  fill="var(--ink-soft)"
                >
                  INICIO
                </text>
              </g>

              {/* Etiquetas de pasillos/zonas fijadas al caminar */}
              {etiquetasLocales.map((etq) => {
                const pt = proyeccion.toSvg(etq.mx, etq.my);
                return (
                  <g key={etq.id}>
                    <rect
                      x={pt.x - Math.min(14, etq.nombre.length * 0.85 + 2.4)}
                      y={pt.y - 6.6}
                      width={Math.min(28, etq.nombre.length * 1.7 + 4.8)}
                      height="4.4"
                      rx="1.2"
                      fill="var(--card)"
                      stroke="var(--line)"
                      strokeWidth="0.4"
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 3.6}
                      textAnchor="middle"
                      fontSize="2.2"
                      fontWeight="600"
                      fill="var(--ink)"
                    >
                      {etq.nombre.slice(0, 16)}
                    </text>
                  </g>
                );
              })}

              {/* Pines de productos ubicados en el recorrido */}
              {pinesCaminados.map((p) => {
                const pt = proyeccion.toSvg(p.mx, p.my);
                const comprado = Boolean(p.item.comprado);
                const nombreCorto =
                  (p.item.productName || "").length > 14
                    ? `${p.item.productName.slice(0, 13)}…`
                    : p.item.productName || "";
                return (
                  <g key={`wpin-${p.originalIdx}`}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="2.6"
                      fill={comprado ? "var(--sage)" : "var(--blue)"}
                      stroke="var(--card)"
                      strokeWidth="0.55"
                    />
                    <text
                      x={pt.x}
                      y={pt.y + 0.9}
                      textAnchor="middle"
                      fontSize="2.3"
                      fontWeight="700"
                      fill="#ffffff"
                    >
                      {comprado ? "✓" : p.ordenPin}
                    </text>
                    <text
                      x={pt.x}
                      y={pt.y + 5.2}
                      textAnchor="middle"
                      fontSize="2.1"
                      fontWeight="600"
                      fill="var(--ink)"
                    >
                      {nombreCorto}
                    </text>
                  </g>
                );
              })}

              {/* Posición actual del usuario + cono de dirección en vivo */}
              {grabando && (
                <g
                  transform={`translate(${posActualSvg.x}, ${posActualSvg.y}) rotate(${estadoCaminata.headingDeg})`}
                >
                  <path
                    d="M 0 0 L -3.5 -8.5 A 9 9 0 0 1 3.5 -8.5 Z"
                    fill="var(--blue)"
                    opacity="0.22"
                  />
                  <circle
                    cx="0"
                    cy="0"
                    r="3.2"
                    fill="var(--blue)"
                    opacity="0.22"
                  />
                  <circle
                    cx="0"
                    cy="0"
                    r="2"
                    fill="var(--blue)"
                    stroke="#ffffff"
                    strokeWidth="0.7"
                  />
                </g>
              )}

              {/* Barra de escala en metros */}
              <g transform={`translate(4, ${VIEWBOX_H - 4.2})`}>
                <line
                  x1="0"
                  y1="0"
                  x2={proyeccion.anchoBarraSvg}
                  y2="0"
                  stroke="var(--ink-soft)"
                  strokeWidth="0.55"
                />
                <line x1="0" y1="-1" x2="0" y2="1" stroke="var(--ink-soft)" strokeWidth="0.55" />
                <line
                  x1={proyeccion.anchoBarraSvg}
                  y1="-1"
                  x2={proyeccion.anchoBarraSvg}
                  y2="1"
                  stroke="var(--ink-soft)"
                  strokeWidth="0.55"
                />
                <text
                  x={proyeccion.anchoBarraSvg + 1.5}
                  y="0.8"
                  fontSize="2.2"
                  fontWeight="600"
                  fill="var(--ink-soft)"
                >
                  {proyeccion.metrosBarra} m
                </text>
              </g>
            </svg>
          </div>

          {/* Controles de calibración y paso manual durante el trazado */}
          {grabando ? (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = !snap90;
                    setSnap90(next);
                    trackerRef.current?.setSnap90(next);
                  }}
                  className="min-h-[30px] rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer"
                  style={{
                    borderColor: snap90 ? "var(--blue)" : "var(--line)",
                    background: snap90 ? "var(--blue-bg)" : "transparent",
                    color: snap90 ? "var(--blue)" : "var(--ink-soft)",
                  }}
                >
                  Alinear 90°
                </button>
                <button
                  type="button"
                  onClick={() => trackerRef.current?.girarOffset(-90)}
                  className="min-h-[30px] rounded-md border border-[var(--line)] bg-[var(--paper)] px-2 py-1 text-[11px] font-medium text-[var(--ink)] cursor-pointer"
                  title="Corregir giro 90° a la izquierda"
                >
                  ↺ -90°
                </button>
                <button
                  type="button"
                  onClick={() => trackerRef.current?.girarOffset(90)}
                  className="min-h-[30px] rounded-md border border-[var(--line)] bg-[var(--paper)] px-2 py-1 text-[11px] font-medium text-[var(--ink)] cursor-pointer"
                  title="Corregir giro 90° a la derecha"
                >
                  ↻ +90°
                </button>
                <button
                  type="button"
                  onClick={() => trackerRef.current?.recentrarRumbo()}
                  className="min-h-[30px] rounded-md border border-[var(--line)] bg-[var(--paper)] px-2 py-1 text-[11px] font-medium text-[var(--ink-soft)] cursor-pointer"
                  title="Establecer dirección actual como frente"
                >
                  Frente aquí
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => trackerRef.current?.avanzarPaso()}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[var(--blue)] bg-[var(--blue-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--blue)] cursor-pointer"
                  title="Avanzar 1 paso manualmente si el carrito amortigua el sensor"
                >
                  <Plus size={12} /> 1 paso
                </button>
                <button
                  type="button"
                  onClick={reiniciarRecorrido}
                  title="Borrar y reiniciar trazo desde el inicio"
                  className="flex h-[30px] w-[30px] items-center justify-center rounded-md border border-[var(--line)] bg-transparent text-[var(--ink-soft)] cursor-pointer"
                >
                  <RotateCcw size={12} />
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-soft)]">
              <span>
                {tieneTrazoGuardado
                  ? `Mapa guardado de ${tiendaNombre} (${trazoVisible.length} puntos · ${pinesCaminados.length} producto(s) con pin)`
                  : "Pulsa «Grabar mapa caminando» en la entrada del súper para trazar tu mapa real mientras caminas."}
              </span>
              {sensorDetectado && <span>Sensores listos</span>}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* MODO 2: PLANO POR PASILLOS EDITABLE                                 */}
      {/* =================================================================== */}
      {modoMapa === "plano" && !editandoPlano && !productoParaUbicar && ruta?.siguienteParada && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line-soft)] px-3.5 py-2"
          style={{ background: "var(--blue-bg)" }}
        >
          <button
            type="button"
            onClick={() =>
              onSelectZonaFiltro &&
              onSelectZonaFiltro(
                zonaFiltradaId === ruta.siguienteParada.zona.id
                  ? null
                  : ruta.siguienteParada.zona.id
              )
            }
            className="flex min-w-0 flex-1 items-center gap-2 border-0 bg-transparent p-0 text-left cursor-pointer"
          >
            <span
              className="despensa-mono flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
              style={{ background: "var(--blue)" }}
            >
              {ruta.siguienteParada.numeroParada}
            </span>
            <div className="min-w-0">
              <div className="truncate text-[12.5px] font-semibold text-[var(--ink)]">
                Siguiente parada: {ruta.siguienteParada.zona.nombre}
              </div>
              <div className="truncate text-[11px] text-[var(--ink-soft)]">
                {ruta.siguienteParada.pendientes} producto(s) aquí
                {ruta.proximaDespues ? ` · Luego ${ruta.proximaDespues.zona.nombre}` : " · Luego a Cajas"}
              </div>
            </div>
          </button>

          {zonaFiltradaId && (
            <button
              type="button"
              onClick={() => onSelectZonaFiltro && onSelectZonaFiltro(null)}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-[var(--blue)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-medium text-[var(--blue)] cursor-pointer whitespace-nowrap"
            >
              <span>Ver todos</span>
              <X size={12} />
            </button>
          )}
        </div>
      )}

      {modoMapa === "plano" && productoParaUbicar && !editandoPlano && (
        <div
          className="border-b border-[var(--line-soft)] px-3.5 py-3"
          style={{ background: "var(--blue-bg)" }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--blue)]">
                <MapPin size={14} className="shrink-0" />
                <span className="truncate">
                  ¿Dónde está "{productoParaUbicar.productName}"?
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--ink-soft)]">
                Toca el lugar exacto en el plano o elige su pasillo con un toque.
              </div>
            </div>
            <button
              type="button"
              onClick={onCancelarUbicar}
              aria-label="Cerrar ubicación"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-0 bg-transparent text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>

          <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1">
            {zonasComprables.map((z) => {
              const esSugerida = zonaSugerida?.id === z.id;
              const esActual = productoParaUbicar.zonaId === z.id;
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => {
                    const c = centroDeZona(z);
                    onGuardarUbicacionProducto &&
                      onGuardarUbicacionProducto({
                        ...productoParaUbicar,
                        zonaId: z.id,
                        estante: estanteNota,
                        x: c.x,
                        y: c.y,
                      });
                  }}
                  className="min-h-[34px] shrink-0 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap cursor-pointer"
                  style={{
                    borderColor:
                      esActual || esSugerida ? "var(--blue)" : "var(--line)",
                    background: esActual ? "var(--blue)" : "var(--card)",
                    color: esActual
                      ? "#fff"
                      : esSugerida
                      ? "var(--blue)"
                      : "var(--ink)",
                  }}
                >
                  {z.nombre}
                  {esSugerida && !esActual ? " · Sugerido" : ""}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center gap-2">
            <input
              type="text"
              value={estanteNota}
              maxLength={60}
              onChange={(e) => setEstanteNota(e.target.value)}
              placeholder="Nota opcional de anaquel (ej. Lado derecho, nivel medio)…"
              className="min-h-[34px] flex-1 rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 text-[11.5px] text-[var(--ink)] placeholder:text-[var(--ink-soft)]"
            />
          </div>
        </div>
      )}

      {expandido && modoMapa === "plano" && (
        <div className="p-3">
          <div className="relative overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--paper)]">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
              onClick={handleSvgClick}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerCancel={handleSvgPointerUp}
              className="block h-auto w-full select-none"
              style={{
                touchAction: editandoPlano ? "none" : "manipulation",
                cursor: editandoPlano
                  ? "grab"
                  : productoParaUbicar
                  ? "crosshair"
                  : "pointer",
              }}
            >
              <defs>
                <pattern
                  id="grid-super-retail"
                  width="5"
                  height="5"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 5 0 L 0 0 0 5"
                    fill="none"
                    stroke="var(--line-soft)"
                    strokeWidth="0.22"
                  />
                </pattern>
              </defs>
              <rect
                x="0"
                y="0"
                width={VIEWBOX_W}
                height={VIEWBOX_H}
                fill="url(#grid-super-retail)"
              />

              {zonasActivas.map((z) => {
                const parada = paradasPorZonaId.get(z.id);
                const esSiguiente =
                  !editandoPlano && ruta?.siguienteParada?.zona?.id === z.id;
                const esFiltrada = !editandoPlano && zonaFiltradaId === z.id;
                const esEditSel = editandoPlano && zonaEditId === z.id;
                const completada =
                  parada && parada.pendientes === 0 && parada.comprados > 0;
                const tienePendientes = parada && parada.pendientes > 0;

                let fill = "var(--card)";
                let stroke = "var(--line)";
                let strokeW = 0.45;
                let textFill = "var(--ink-soft)";

                if (z.tipo === "entrada") {
                  fill = "var(--blue-bg)";
                  stroke = "var(--blue)";
                  textFill = "var(--blue)";
                } else if (z.tipo === "cajas") {
                  fill = "var(--line-soft)";
                  stroke = "var(--line)";
                  textFill = "var(--ink-soft)";
                } else if (esEditSel) {
                  fill = "var(--blue-bg)";
                  stroke = "var(--blue)";
                  strokeW = 0.9;
                  textFill = "var(--blue)";
                } else if (esFiltrada || esSiguiente) {
                  fill = "var(--blue-bg)";
                  stroke = "var(--blue)";
                  strokeW = esFiltrada ? 0.95 : 0.75;
                  textFill = "var(--blue)";
                } else if (tienePendientes) {
                  fill = "var(--blue-bg)";
                  stroke = "var(--blue)";
                  strokeW = 0.5;
                  textFill = "var(--ink)";
                } else if (completada) {
                  fill = "var(--sage-bg)";
                  stroke = "var(--sage)";
                  strokeW = 0.55;
                  textFill = "var(--sage)";
                }

                const cx = z.x + z.w / 2;
                const cy = z.y + z.h / 2;
                const label = z.w >= 20 ? z.nombre : z.corta || z.nombre;
                const labelClip =
                  label.length > 18 ? `${label.slice(0, 17)}…` : label;

                return (
                  <g
                    key={z.id}
                    onPointerDown={(e) => handleZonaPointerDown(e, z)}
                    style={{
                      cursor: editandoPlano
                        ? "grab"
                        : z.tipo === "entrada" || z.tipo === "cajas"
                        ? "default"
                        : productoParaUbicar
                        ? "crosshair"
                        : "pointer",
                    }}
                  >
                    <rect
                      x={z.x}
                      y={z.y}
                      width={z.w}
                      height={z.h}
                      rx="1.6"
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={strokeW}
                    />
                    <text
                      x={cx}
                      y={cy + (parada && !editandoPlano ? 4.2 : 1)}
                      textAnchor="middle"
                      fontSize={z.w >= 20 ? "2.6" : "2.4"}
                      fontWeight="600"
                      fill={textFill}
                      style={{ pointerEvents: "none" }}
                    >
                      {labelClip}
                    </text>
                  </g>
                );
              })}

              {polylinePointsPlano && (
                <polyline
                  points={polylinePointsPlano}
                  fill="none"
                  stroke="var(--blue)"
                  strokeWidth="0.7"
                  strokeDasharray="1.8 1.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.72"
                  style={{ pointerEvents: "none" }}
                />
              )}

              {!editandoPlano &&
                (ruta?.enriquecidos || [])
                  .filter((e) => e.estaMapeado && e.pinX != null && e.pinY != null)
                  .map((e) => (
                    <circle
                      key={`pin-${e.originalIdx}`}
                      cx={e.pinX}
                      cy={e.pinY}
                      r={e.item.comprado ? 1.15 : 1.4}
                      fill={e.item.comprado ? "var(--sage)" : "var(--blue)"}
                      stroke="var(--card)"
                      strokeWidth="0.45"
                      opacity="0.88"
                      style={{ pointerEvents: "none" }}
                    />
                  ))}

              {!editandoPlano &&
                (ruta?.paradas || []).map((p) => {
                  const c = centroDeZona(p.zona);
                  const esCompletada = p.pendientes === 0;
                  const esSiguiente = ruta?.siguienteParada?.zona?.id === p.zona.id;
                  const badgeY = Math.max(p.zona.y + 3.8, c.y - 2.2);
                  return (
                    <g key={`stop-${p.zona.id}`} style={{ pointerEvents: "none" }}>
                      {esSiguiente && (
                        <circle
                          cx={c.x}
                          cy={badgeY}
                          r="4.2"
                          fill="var(--blue)"
                          opacity="0.18"
                        />
                      )}
                      <circle
                        cx={c.x}
                        cy={badgeY}
                        r="2.9"
                        fill={esCompletada ? "var(--sage)" : "var(--blue)"}
                        stroke="var(--card)"
                        strokeWidth="0.55"
                      />
                      <text
                        x={c.x}
                        y={badgeY + 0.95}
                        textAnchor="middle"
                        fontSize="2.55"
                        fontWeight="700"
                        fill="#ffffff"
                      >
                        {esCompletada ? "✓" : p.numeroParada}
                      </text>
                    </g>
                  );
                })}
            </svg>
          </div>

          {!editandoPlano && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-soft)]">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ background: "var(--blue)" }}
                  />
                  Pendiente (orden de ruta)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ background: "var(--sage)" }}
                  />
                  En carrito
                </span>
              </div>
              <span>Toca un pasillo para filtrar sus productos</span>
            </div>
          )}

          {editandoPlano && (
            <div className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--paper)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ink)]">
                  Arrastra los pasillos en el mapa o edita la zona seleccionada
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={agregarPasillo}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--card)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink)] cursor-pointer"
                  >
                    <Plus size={12} />
                    <span>Pasillo</span>
                  </button>
                  <button
                    type="button"
                    onClick={restaurarDefault}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--card)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-soft)] cursor-pointer"
                    title="Restaurar plano base"
                  >
                    <RotateCcw size={12} />
                    <span>Base</span>
                  </button>
                </div>
              </div>

              {zonaSeleccionadaEdit && (
                <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-[var(--line-soft)] pt-2.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--ink-soft)]">
                      Nombre de la zona
                    </label>
                    <input
                      type="text"
                      maxLength={48}
                      value={zonaSeleccionadaEdit.nombre}
                      onChange={(e) =>
                        actualizarZonaDraft(zonaSeleccionadaEdit.id, {
                          nombre: e.target.value,
                        })
                      }
                      className="min-h-[34px] w-full rounded-md border border-[var(--line)] bg-[var(--card)] px-2.5 text-xs text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--ink-soft)]">
                      Etiqueta corta en mapa
                    </label>
                    <input
                      type="text"
                      maxLength={12}
                      value={zonaSeleccionadaEdit.corta || ""}
                      onChange={(e) =>
                        actualizarZonaDraft(zonaSeleccionadaEdit.id, {
                          corta: e.target.value,
                        })
                      }
                      className="min-h-[34px] w-full rounded-md border border-[var(--line)] bg-[var(--card)] px-2.5 text-xs text-[var(--ink)]"
                    />
                  </div>
                  <div className="flex flex-wrap items-end justify-between gap-1.5">
                    {zonaSeleccionadaEdit.tipo !== "entrada" &&
                      zonaSeleccionadaEdit.tipo !== "cajas" && (
                        <>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moverOrdenZona(zonaSeleccionadaEdit.id, -1)}
                              title="Visitar antes en la ruta"
                              className="inline-flex h-[34px] items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--card)] px-2 text-[11px] text-[var(--ink)] cursor-pointer"
                            >
                              <ArrowUp size={12} /> Antes
                            </button>
                            <button
                              type="button"
                              onClick={() => moverOrdenZona(zonaSeleccionadaEdit.id, 1)}
                              title="Visitar después en la ruta"
                              className="inline-flex h-[34px] items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--card)] px-2 text-[11px] text-[var(--ink)] cursor-pointer"
                            >
                              <ArrowDown size={12} /> Después
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => eliminarZonaDraft(zonaSeleccionadaEdit.id)}
                            aria-label="Eliminar zona"
                            className="flex h-[34px] w-[34px] items-center justify-center rounded-md border border-[var(--line)] bg-[var(--card)] text-[var(--stamp)] cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
