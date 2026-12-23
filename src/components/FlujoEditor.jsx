import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  useNodesState,
  useEdgesState,
  ReactFlowProvider,
  useReactFlow,
  MarkerType,
} from "reactflow";
import "reactflow/dist/style.css";
import {
  TrendingUp,
  HeartHandshake,
  PiggyBank,
  Home,
  ShoppingBag,
  Landmark,
  LineChart,
  Layers,
  Plus,
  Trash2,
  Copy,
  Save,
  Check,
  RotateCcw,
  LayoutGrid,
  ArrowDown,
  ArrowRight,
  X,
  AlertTriangle,
  ExternalLink,
  Link2,
  Settings2,
} from "lucide-react";
import { saveFlujo } from "../lib/db";
import { confirm } from "../lib/confirm";
import {
  TIPOS_NODO,
  LISTA_TIPOS_NODO,
  PALETA_COLORES_NODO,
  formatMoneyRD,
  generarIdNodo,
  calcularContextoFinanciero,
  calcularFlujoNodos,
  crearFlujoInicial,
  autoOrganizarNodos,
  serializarFlujo,
} from "../lib/flujoNodos";

const ICONOS_TIPO = {
  ingreso: TrendingUp,
  diezmo: HeartHandshake,
  ahorro: PiggyBank,
  fijo: Home,
  variable: ShoppingBag,
  deuda: Landmark,
  inversion: LineChart,
  custom: Layers,
};

function NodoFinanciero({ data, selected }) {
  const tipoInfo = TIPOS_NODO[data.tipo] || TIPOS_NODO.custom;
  const Icono = ICONOS_TIPO[data.tipo] || Layers;
  const color = data.color || tipoInfo.color;
  const calc = data._calc || {
    entrada: 0,
    asignado: 0,
    salida: 0,
    deficit: 0,
    pctIngreso: 0,
    pctEntrada: 0,
    tieneHijos: false,
    tienePadres: false,
  };
  const esLR = data._direccion === "LR";
  const esIngreso = data.tipo === "ingreso" || data.role === "ingreso";
  const hayDeficit = calc.deficit > 0.5;
  const modo = data.modoCalculo || tipoInfo.defaultModo;

  const badgeTexto = useMemo(() => {
    if (modo === "auto") return "Auto";
    if (modo === "remanente") return "Resto";
    if (modo === "fijo") return "Fijo";
    if (modo === "porcentaje") {
      return `${Number(data.valor) || 0}%${data.basePorcentaje === "ingreso_total" ? " ing." : ""}`;
    }
    return "";
  }, [modo, data.valor, data.basePorcentaje]);

  const pctBarra = esIngreso
    ? 100
    : Math.max(0, Math.min(100, Math.round(calc.pctIngreso || 0)));

  return (
    <div
      style={{
        width: 284,
        background: "var(--card, #111827)",
        border: `1.5px solid ${hayDeficit ? "#ef4444" : selected ? color : "var(--line, #1f293d)"}`,
        borderRadius: 16,
        boxShadow: selected
          ? `0 0 0 3px ${color}33, 0 10px 26px rgba(0,0,0,0.32)`
          : "0 4px 14px rgba(0,0,0,0.22)",
        overflow: "hidden",
        color: "var(--ink, #f8fafc)",
        transition: "border-color 0.15s ease, box-shadow 0.15s ease",
        cursor: "pointer",
      }}
    >
      {/* Target Handle */}
      {!esIngreso && (
        <Handle
          type="target"
          position={esLR ? Position.Left : Position.Top}
          style={{
            width: 13,
            height: 13,
            background: color,
            border: "2px solid var(--card, #111827)",
            boxShadow: `0 0 0 2px ${color}55`,
          }}
        />
      )}
      {esIngreso && (
        <Handle
          type="target"
          position={esLR ? Position.Left : Position.Top}
          style={{
            width: 10,
            height: 10,
            background: "var(--muted-line, #2e3e5c)",
            border: "2px solid var(--card, #111827)",
            opacity: 0.45,
          }}
        />
      )}

      {/* Franja superior de color */}
      <div style={{ height: 5, background: hayDeficit ? "#ef4444" : color, width: "100%" }} />

      <div style={{ padding: "12px 14px 13px" }}>
        {/* Header: Icono grande visible + Nombre grande */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
          <div
            style={{
              width: 46,
              height: 46,
              minWidth: 46,
              borderRadius: 13,
              background: hayDeficit ? "#ef4444" : color,
              color: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              boxShadow: `0 4px 12px ${hayDeficit ? "#ef4444" : color}4d`,
            }}
          >
            <Icono size={25} strokeWidth={2.25} style={{ display: "block", flexShrink: 0 }} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: 18,
                fontWeight: 800,
                lineHeight: 1.18,
                letterSpacing: "-0.02em",
                color: "var(--ink, #f8fafc)",
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
                wordBreak: "break-word",
              }}
            >
              {data.label || tipoInfo.label}
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                marginTop: 4,
                flexWrap: "wrap",
              }}
            >
              <span
                style={{
                  fontSize: 11.5,
                  color: "var(--ink-soft, #94a3b8)",
                  lineHeight: 1.2,
                }}
              >
                {data._subtitulo || tipoInfo.label}
              </span>
              {badgeTexto && (
                <span
                  className="despensa-mono"
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: "1px 7px",
                    borderRadius: 6,
                    background: `${color}24`,
                    color,
                    border: `1px solid ${color}44`,
                    flexShrink: 0,
                  }}
                >
                  {badgeTexto}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Monto principal */}
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: 6,
          }}
        >
          <span
            className="despensa-mono"
            style={{
              fontSize: 19,
              fontWeight: 700,
              color: hayDeficit ? "#ef4444" : "var(--ink, #f8fafc)",
              letterSpacing: "-0.02em",
            }}
          >
            {formatMoneyRD(esIngreso ? calc.entrada : calc.asignado)}
          </span>
          {!esIngreso && (
            <span className="despensa-mono" style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft, #94a3b8)" }}>
              {Math.round(calc.pctIngreso || 0)}%
            </span>
          )}
        </div>

        {/* Barra de proporción respecto al ingreso */}
        <div
          style={{
            marginTop: 7,
            height: 4,
            borderRadius: 99,
            background: "var(--line, #1f293d)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${pctBarra}%`,
              background: hayDeficit ? "#ef4444" : color,
              borderRadius: 99,
              transition: "width 0.25s ease",
            }}
          />
        </div>

        {/* Pie: salida disponible o alerta de déficit */}
        <div
          style={{
            marginTop: 7,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
            fontSize: 10.5,
            color: hayDeficit ? "#ef4444" : "var(--ink-soft, #94a3b8)",
          }}
        >
          {hayDeficit ? (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
              <AlertTriangle size={11} /> Falta {formatMoneyRD(calc.deficit)}
            </span>
          ) : esIngreso ? (
            <span>
              {calc.tieneHijos ? `Fluye: ${formatMoneyRD(calc.salida)}` : "Conecta para distribuir"}
            </span>
          ) : calc.tieneHijos ? (
            <span>
              Pasa: <strong className="despensa-mono" style={{ color: "var(--ink, #f8fafc)" }}>{formatMoneyRD(calc.salida)}</strong>
            </span>
          ) : (
            <span>{calc.tienePadres ? `Recibe: ${formatMoneyRD(calc.entrada)}` : "Sin conexión"}</span>
          )}
          <Settings2 size={11} style={{ opacity: selected ? 0.95 : 0.45, flexShrink: 0 }} />
        </div>
      </div>

      {/* Source Handle */}
      <Handle
        type="source"
        position={esLR ? Position.Right : Position.Bottom}
        style={{
          width: 13,
          height: 13,
          background: color,
          border: "2px solid var(--card, #111827)",
          boxShadow: `0 0 0 2px ${color}55`,
        }}
      />
    </div>
  );
}

function AristaFinanciera({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
  markerEnd,
}) {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const monto = Number(data?._monto) || 0;
  const pct = Math.round(Number(data?._pctIngreso) || 0);
  const color = selected
    ? "var(--sage, #38bdf8)"
    : data?._sinFondos
    ? "#ef4444"
    : data?._color || "var(--muted-line, #475569)";

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          stroke: color,
          strokeWidth: selected ? 3 : 2,
          strokeDasharray: data?._sinFondos ? "5 5" : "6 4",
          animation: data?._sinFondos ? undefined : "rfFlowDash 1.4s linear infinite",
        }}
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: "absolute",
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: "all",
            cursor: "pointer",
            background: selected ? "var(--sage, #38bdf8)" : "var(--card, #111827)",
            color: selected ? "#0b1220" : data?._sinFondos ? "#ef4444" : "var(--ink, #f8fafc)",
            border: `1px solid ${selected ? "var(--sage, #38bdf8)" : data?._sinFondos ? "#ef444466" : "var(--line, #1f293d)"}`,
            borderRadius: 99,
            padding: "2px 8px",
            fontSize: 10,
            fontWeight: 600,
            fontFamily: "var(--font-mono, 'IBM Plex Mono', monospace)",
            boxShadow: "0 2px 8px rgba(0,0,0,0.28)",
            whiteSpace: "nowrap",
          }}
        >
          {data?.etiqueta ? `${data.etiqueta} · ` : ""}
          {formatMoneyRD(monto)}
          {pct > 0 ? ` · ${pct}%` : ""}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

const NODE_TYPES = { financiero: NodoFinanciero };
const EDGE_TYPES = { financiero: AristaFinanciera };

function FlujoEditorInner({
  flujo,
  fuentesIngreso = [],
  categoriasGasto = [],
  movimientos = [],
  presupuesto = {},
  prestamos = [],
  tarjetas = [],
  metasAhorro = [],
  cuentas = [],
  diezmoConfig = {},
  ahorroAutoConfig = {},
  tipoCambio = 60,
  onNavigate,
}) {
  const { fitView } = useReactFlow();
  const [vistaPeriodo, setVistaPeriodo] = useState("mensual");
  const [direccion, setDireccion] = useState("TB");
  const [menuAgregar, setMenuAgregar] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState(null);
  const [estadoGuardado, setEstadoGuardado] = useState("guardado"); // "guardado" | "pendiente" | "guardando" | "error"
  const [conectarDestinoId, setConectarDestinoId] = useState("");
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 860 : false
  );

  const hydratedRef = useRef(false);
  const saveTimerRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 860);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!menuAgregar) return;
    const onClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuAgregar(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [menuAgregar]);

  const contexto = useMemo(
    () =>
      calcularContextoFinanciero({
        fuentesIngreso,
        categoriasGasto,
        movimientos,
        presupuesto,
        prestamos,
        tarjetas,
        metasAhorro,
        diezmoConfig,
        ahorroAutoConfig,
        tipoCambio,
        vistaPeriodo,
      }),
    [
      fuentesIngreso,
      categoriasGasto,
      movimientos,
      presupuesto,
      prestamos,
      tarjetas,
      metasAhorro,
      diezmoConfig,
      ahorroAutoConfig,
      tipoCambio,
      vistaPeriodo,
    ]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);
  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  // Cargar flujo guardado en Firestore (o inicializar plantilla si está vacío)
  useEffect(() => {
    if (hydratedRef.current) return;
    if (flujo === undefined) return; // Esperar primera respuesta de Firestore

    if (flujo && Array.isArray(flujo.nodes) && flujo.nodes.length > 0) {
      const loadedNodes = flujo.nodes.map((n) => ({
        id: n.id,
        type: "financiero",
        position: n.position || { x: 100, y: 100 },
        data: {
          label: n.data?.label || "Nodo",
          tipo: n.data?.tipo || (n.data?.role === "ingreso" ? "ingreso" : "custom"),
          role: n.data?.role || (n.data?.tipo === "ingreso" ? "ingreso" : undefined),
          color:
            n.data?.color ||
            TIPOS_NODO[n.data?.tipo || "custom"]?.color ||
            "#6366f1",
          modoCalculo:
            n.data?.modoCalculo ||
            TIPOS_NODO[n.data?.tipo || "custom"]?.defaultModo ||
            "porcentaje",
          basePorcentaje: n.data?.basePorcentaje || "entrada",
          valor: Number(n.data?.valor) || 0,
          montoFijo: Number(n.data?.montoFijo) || 0,
          periodoMonto: n.data?.periodoMonto || "mensual",
          fuenteId: n.data?.fuenteId || "",
          metaId: n.data?.metaId || "",
          cuentaId: n.data?.cuentaId || "",
          deudaId: n.data?.deudaId || "",
          nota: n.data?.nota || "",
        },
      }));
      const loadedEdges = (Array.isArray(flujo.edges) ? flujo.edges : []).map((e) => ({
        id: e.id || `e-${e.source}-${e.target}`,
        source: e.source,
        target: e.target,
        type: "financiero",
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
        ...(e.data ? { data: e.data } : {}),
      }));
      setNodes(loadedNodes);
      setEdges(loadedEdges);
      if (flujo.viewport?.direccion === "LR" || flujo.viewport?.direccion === "TB") {
        setDireccion(flujo.viewport.direccion);
      }
    } else {
      const inicial = crearFlujoInicial(contexto, "TB");
      setNodes(inicial.nodes);
      setEdges(
        inicial.edges.map((e) => ({
          ...e,
          markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
        }))
      );
    }
    hydratedRef.current = true;
    setTimeout(() => {
      try {
        fitView({ padding: 0.18, duration: 250 });
      } catch {}
    }, 80);
  }, [flujo, contexto, setNodes, setEdges, fitView]);

  // Persistencia debounced en Firestore
  const guardarAhora = useCallback(
    async (nodesActuales, edgesActuales, dirActual = direccion) => {
      try {
        setEstadoGuardado("guardando");
        const clean = serializarFlujo(nodesActuales, edgesActuales);
        await saveFlujo(clean.nodes, clean.edges, { direccion: dirActual });
        setEstadoGuardado("guardado");
      } catch (err) {
        console.error("Error guardando flujo:", err);
        setEstadoGuardado("error");
      }
    },
    [direccion]
  );

  const programarGuardado = useCallback(
    (nextNodes, nextEdges, dirActual = direccion) => {
      if (!hydratedRef.current) return;
      setEstadoGuardado("pendiente");
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        guardarAhora(nextNodes, nextEdges, dirActual);
      }, 650);
    },
    [guardarAhora, direccion]
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  // Calcular flujo en vivo a partir de nodos + aristas + contexto financiero real
  const calculo = useMemo(
    () => calcularFlujoNodos(nodes, edges, contexto),
    [nodes, edges, contexto]
  );

  // Enriquecer nodos y aristas con sus cálculos y metadatos de render
  const nodesRender = useMemo(() => {
    return nodes.map((n) => {
      const d = n.data || {};
      const calc = calculo.nodeResults.get(n.id);
      let subtitulo = "";
      if (d.tipo === "ingreso") {
        if (d.fuenteId) {
          const f = contexto.fuentesItems.find((it) => it.id === d.fuenteId);
          subtitulo = f ? f.nombre : "Fuente específica";
        } else {
          subtitulo =
            d.modoCalculo === "fijo"
              ? "Monto manual"
              : `${contexto.fuentesItems.length} fuente(s) activa(s)`;
        }
      } else if (d.tipo === "ahorro" && d.metaId) {
        const meta = (metasAhorro || []).find((m) => m.id === d.metaId);
        if (meta) subtitulo = meta.nombre;
      } else if (d.tipo === "ahorro" && d.cuentaId) {
        const cta = (cuentas || []).find((c) => c.id === d.cuentaId);
        if (cta) subtitulo = cta.nombre || cta.name;
      } else if (d.tipo === "deuda" && d.deudaId) {
        const debt = contexto.deudasItems.find((it) => it.id === d.deudaId);
        if (debt) subtitulo = debt.nombre;
      } else if (d.tipo === "fijo") {
        subtitulo =
          d.modoCalculo === "auto"
            ? `${contexto.fijosItems.length} cat. fijas`
            : "Gastos fijos";
      } else if (d.tipo === "variable") {
        subtitulo =
          d.modoCalculo === "auto"
            ? `${contexto.variablesItems.length} cat. variables`
            : "Gastos variables";
      }
      return {
        ...n,
        selected: n.id === selectedNodeId,
        data: {
          ...d,
          _calc: calc,
          _direccion: direccion,
          _subtitulo: subtitulo,
        },
      };
    });
  }, [nodes, calculo.nodeResults, selectedNodeId, direccion, contexto, metasAhorro, cuentas]);

  const edgesRender = useMemo(() => {
    const nodeColorMap = new Map(nodes.map((n) => [n.id, n.data?.color || "#64748b"]));
    return edges.map((e) => {
      const flow = calculo.edgeFlows.get(e.id) || { monto: 0, pctIngreso: 0 };
      const sinFondos = flow.monto <= 0.01;
      const color = nodeColorMap.get(e.source) || "#64748b";
      return {
        ...e,
        type: "financiero",
        selected: e.id === selectedEdgeId,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 14,
          height: 14,
          color: e.id === selectedEdgeId ? "#38bdf8" : sinFondos ? "#ef4444" : color,
        },
        data: {
          ...(e.data || {}),
          _monto: flow.monto,
          _pctIngreso: flow.pctIngreso,
          _sinFondos: sinFondos,
          _color: color,
        },
      };
    });
  }, [edges, nodes, calculo.edgeFlows, selectedEdgeId]);

  const handleConnect = useCallback(
    (params) => {
      if (!params.source || !params.target || params.source === params.target) return;
      const yaExiste = edges.some(
        (e) => e.source === params.source && e.target === params.target
      );
      if (yaExiste) return;
      const newEdge = {
        id: `e-${params.source}-${params.target}-${Date.now().toString(36)}`,
        source: params.source,
        target: params.target,
        type: "financiero",
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
      };
      const nextEdges = [...edges, newEdge];
      setEdges(nextEdges);
      programarGuardado(nodes, nextEdges);
    },
    [edges, nodes, setEdges, programarGuardado]
  );

  const handleNodesChangeWrapped = useCallback(
    (changes) => {
      onNodesChange(changes);
      const huboMovimiento = changes.some((c) => c.type === "position" && c.dragging === false);
      const huboEliminacion = changes.some((c) => c.type === "remove");
      if (huboMovimiento || huboEliminacion) {
        setTimeout(() => {
          programarGuardado(nodesRef.current, edgesRef.current);
        }, 30);
      }
    },
    [onNodesChange, programarGuardado]
  );

  const handleEdgesChangeWrapped = useCallback(
    (changes) => {
      onEdgesChange(changes);
      if (changes.some((c) => c.type === "remove")) {
        setTimeout(() => {
          programarGuardado(nodesRef.current, edgesRef.current);
        }, 30);
      }
    },
    [onEdgesChange, programarGuardado]
  );

  const agregarNodo = (tipoId) => {
    const info = TIPOS_NODO[tipoId] || TIPOS_NODO.custom;
    const id = generarIdNodo(tipoId);
    const baseNode = nodes.find((n) => n.id === selectedNodeId) || nodes[nodes.length - 1];
    const position = baseNode
      ? {
          x: (baseNode.position?.x ?? 200) + (direccion === "LR" ? 300 : 40),
          y: (baseNode.position?.y ?? 100) + (direccion === "LR" ? 40 : 200),
        }
      : { x: 240, y: 120 };

    const nuevo = {
      id,
      type: "financiero",
      position,
      data: {
        label: info.label,
        tipo: info.id,
        ...(info.id === "ingreso" ? { role: "ingreso" } : {}),
        color: info.color,
        modoCalculo: info.defaultModo,
        basePorcentaje: info.defaultBase,
        valor: info.defaultValor,
        montoFijo: 0,
        periodoMonto: "mensual",
        fuenteId: "",
        metaId: "",
        cuentaId: "",
        deudaId: "",
        nota: "",
      },
    };

    const nextNodes = [...nodes, nuevo];
    let nextEdges = edges;
    // Si hay un nodo seleccionado y el nuevo no es de ingreso, conectarlo automáticamente
    if (selectedNodeId && info.id !== "ingreso") {
      nextEdges = [
        ...edges,
        {
          id: `e-${selectedNodeId}-${id}`,
          source: selectedNodeId,
          target: id,
          type: "financiero",
          markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
        },
      ];
    }

    setNodes(nextNodes);
    setEdges(nextEdges);
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
    setMenuAgregar(false);
    programarGuardado(nextNodes, nextEdges);
  };

  const actualizarNodo = (id, patch) => {
    const nextNodes = nodes.map((n) => {
      if (n.id !== id) return n;
      const mergedData = { ...n.data, ...patch };
      if (patch.tipo) {
        if (patch.tipo === "ingreso") mergedData.role = "ingreso";
        else delete mergedData.role;
      }
      return { ...n, data: mergedData };
    });
    setNodes(nextNodes);
    programarGuardado(nextNodes, edges);
  };

  const duplicarNodo = (id) => {
    const orig = nodes.find((n) => n.id === id);
    if (!orig) return;
    const newId = generarIdNodo(orig.data?.tipo || "nodo");
    const copia = {
      ...orig,
      id: newId,
      position: { x: orig.position.x + 50, y: orig.position.y + 60 },
      data: { ...orig.data, label: `${orig.data.label} (copia)` },
    };
    const nextNodes = [...nodes, copia];
    setNodes(nextNodes);
    setSelectedNodeId(newId);
    programarGuardado(nextNodes, edges);
  };

  const eliminarNodo = async (id) => {
    const nodo = nodes.find((n) => n.id === id);
    if (!nodo) return;
    if (!(await confirm(`¿Eliminar el nodo "${nodo.data?.label}" y sus conexiones?`, { confirmLabel: "Eliminar", danger: true }))) {
      return;
    }
    const nextNodes = nodes.filter((n) => n.id !== id);
    const nextEdges = edges.filter((e) => e.source !== id && e.target !== id);
    setNodes(nextNodes);
    setEdges(nextEdges);
    setSelectedNodeId(null);
    programarGuardado(nextNodes, nextEdges);
  };

  const actualizarArista = (id, patch) => {
    const nextEdges = edges.map((e) =>
      e.id === id ? { ...e, data: { ...(e.data || {}), ...patch } } : e
    );
    setEdges(nextEdges);
    programarGuardado(nodes, nextEdges);
  };

  const eliminarArista = (id) => {
    const nextEdges = edges.filter((e) => e.id !== id);
    setEdges(nextEdges);
    if (selectedEdgeId === id) setSelectedEdgeId(null);
    programarGuardado(nodes, nextEdges);
  };

  const handleOrganizar = (dirOverride) => {
    const dir = dirOverride || direccion;
    setDireccion(dir);
    const organized = autoOrganizarNodos(nodes, edges, dir);
    setNodes(organized);
    programarGuardado(organized, edges, dir);
    setTimeout(() => {
      try {
        fitView({ padding: 0.18, duration: 300 });
      } catch {}
    }, 60);
  };

  const handleRestablecerPlantilla = async () => {
    if (
      !(await confirm(
        "¿Reemplazar tu diagrama actual por la plantilla sugerida (Ingreso → Diezmo → Gastos → Ahorro → Inversión)?",
        { confirmLabel: "Restablecer", danger: true }
      ))
    ) {
      return;
    }
    const inicial = crearFlujoInicial(contexto, direccion);
    const initialEdges = inicial.edges.map((e) => ({
      ...e,
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
    }));
    setNodes(inicial.nodes);
    setEdges(initialEdges);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    programarGuardado(inicial.nodes, initialEdges);
    setTimeout(() => {
      try {
        fitView({ padding: 0.18, duration: 300 });
      } catch {}
    }, 80);
  };

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId]
  );
  const selectedNodeCalc = selectedNode ? calculo.nodeResults.get(selectedNode.id) : null;
  const selectedEdge = useMemo(
    () => edges.find((e) => e.id === selectedEdgeId) || null,
    [edges, selectedEdgeId]
  );

  const nodosParaConectar = useMemo(() => {
    if (!selectedNode) return [];
    const yaConectados = new Set(
      edges.filter((e) => e.source === selectedNode.id).map((e) => e.target)
    );
    return nodes.filter((n) => n.id !== selectedNode.id && !yaConectados.has(n.id));
  }, [selectedNode, nodes, edges]);

  const conexionesNodo = useMemo(() => {
    if (!selectedNode) return { entrantes: [], salientes: [] };
    return {
      entrantes: edges.filter((e) => e.target === selectedNode.id),
      salientes: edges.filter((e) => e.source === selectedNode.id),
    };
  }, [selectedNode, edges]);

  const tipoInfoSel = selectedNode ? TIPOS_NODO[selectedNode.data?.tipo] || TIPOS_NODO.custom : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <style>{`
        @keyframes rfFlowDash {
          from { stroke-dashoffset: 20; }
          to { stroke-dashoffset: 0; }
        }
        .react-flow__controls button {
          background: var(--card, #111827);
          color: var(--ink, #f8fafc);
          border-bottom: 1px solid var(--line, #1f293d);
        }
        .react-flow__controls button:hover {
          background: var(--line-soft, #151e30);
        }
        .react-flow__controls svg {
          fill: currentColor;
        }
      `}</style>

      {/* Barra superior: KPIs + Periodo + Acciones */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          background: "var(--card, #111827)",
          border: "1px solid var(--line, #1f293d)",
          borderRadius: 12,
          padding: "10px 12px",
        }}
      >
        {/* Izquierda: Selector periodo + Resumen numérico */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div
            style={{
              display: "inline-flex",
              padding: 3,
              borderRadius: 9,
              background: "var(--paper, #0a0f1d)",
              border: "1px solid var(--line, #1f293d)",
            }}
          >
            {[
              { id: "mensual", label: "Mensual" },
              { id: "quincenal", label: "Quincenal" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setVistaPeriodo(p.id)}
                style={{
                  padding: "4px 11px",
                  fontSize: 12,
                  fontWeight: 600,
                  borderRadius: 6,
                  border: "none",
                  cursor: "pointer",
                  background: vistaPeriodo === p.id ? "var(--sage, #38bdf8)" : "transparent",
                  color: vistaPeriodo === p.id ? "#0b1220" : "var(--ink-soft, #94a3b8)",
                }}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 10, color: "var(--ink-soft, #94a3b8)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Ingreso
              </div>
              <div className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700, color: "#10b981" }}>
                {formatMoneyRD(calculo.totalIngreso)}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 10, color: "var(--ink-soft, #94a3b8)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Asignado
              </div>
              <div className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink, #f8fafc)" }}>
                {formatMoneyRD(calculo.totalAsignado)}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 10, color: "var(--ink-soft, #94a3b8)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                {calculo.disponible < 0 ? "Déficit" : "Libre"}
              </div>
              <div
                className="despensa-mono"
                style={{
                  fontSize: 13.5,
                  fontWeight: 700,
                  color: calculo.disponible < 0 ? "#ef4444" : "var(--sage, #38bdf8)",
                }}
              >
                {formatMoneyRD(calculo.disponible)}
              </div>
            </div>
          </div>
        </div>

        {/* Derecha: Agregar nodo, dirección, organizar, plantilla, guardar */}
        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
          <div ref={menuRef} style={{ position: "relative" }}>
            <button
              type="button"
              onClick={() => setMenuAgregar((s) => !s)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 13px",
                fontSize: 12.5,
                fontWeight: 600,
                background: "var(--sage, #38bdf8)",
                color: "#0b1220",
                border: "none",
                borderRadius: 8,
                cursor: "pointer",
              }}
            >
              <Plus size={14} /> Agregar nodo
            </button>

            {menuAgregar && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(100% + 6px)",
                  right: 0,
                  width: 248,
                  background: "var(--card, #111827)",
                  border: "1px solid var(--line, #1f293d)",
                  borderRadius: 12,
                  padding: 6,
                  boxShadow: "0 14px 36px rgba(0,0,0,0.4)",
                  zIndex: 60,
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                }}
              >
                {LISTA_TIPOS_NODO.map((t) => {
                  const Icono = ICONOS_TIPO[t.id] || Layers;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => agregarNodo(t.id)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 9,
                        width: "100%",
                        padding: "7px 9px",
                        borderRadius: 8,
                        border: "none",
                        background: "transparent",
                        color: "var(--ink, #f8fafc)",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "var(--line-soft, #151e30)")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                      <span
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 7,
                          background: `${t.color}22`,
                          color: t.color,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <Icono size={14} />
                      </span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: 12.5, fontWeight: 600 }}>{t.label}</span>
                        <span style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft, #94a3b8)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {t.descripcion}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleOrganizar(direccion === "TB" ? "LR" : "TB")}
            title={`Cambiar orientación (${direccion === "TB" ? "Horizontal" : "Vertical"})`}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "7px 10px",
              fontSize: 12,
              fontWeight: 500,
              background: "var(--paper, #0a0f1d)",
              color: "var(--ink, #f8fafc)",
              border: "1px solid var(--line, #1f293d)",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            {direccion === "TB" ? <ArrowRight size={13} /> : <ArrowDown size={13} />}
            <span className="hidden sm:inline">{direccion === "TB" ? "Horizontal" : "Vertical"}</span>
          </button>

          <button
            type="button"
            onClick={() => handleOrganizar(direccion)}
            title="Auto-organizar nodos"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "7px 10px",
              fontSize: 12,
              fontWeight: 500,
              background: "var(--paper, #0a0f1d)",
              color: "var(--ink, #f8fafc)",
              border: "1px solid var(--line, #1f293d)",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            <LayoutGrid size={13} />
            <span className="hidden sm:inline">Organizar</span>
          </button>

          <button
            type="button"
            onClick={handleRestablecerPlantilla}
            title="Restablecer plantilla sugerida"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "7px 10px",
              fontSize: 12,
              fontWeight: 500,
              background: "var(--paper, #0a0f1d)",
              color: "var(--ink-soft, #94a3b8)",
              border: "1px solid var(--line, #1f293d)",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            <RotateCcw size={13} />
          </button>

          <button
            type="button"
            onClick={() => guardarAhora(nodes, edges, direccion)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "7px 11px",
              fontSize: 12,
              fontWeight: 600,
              background: estadoGuardado === "error" ? "#ef444422" : "var(--paper, #0a0f1d)",
              color:
                estadoGuardado === "error"
                  ? "#ef4444"
                  : estadoGuardado === "guardado"
                  ? "#10b981"
                  : "var(--amber, #fbbf24)",
              border: `1px solid ${estadoGuardado === "error" ? "#ef4444" : "var(--line, #1f293d)"}`,
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            {estadoGuardado === "guardado" ? <Check size={13} /> : <Save size={13} />}
            <span>
              {estadoGuardado === "guardando"
                ? "Guardando…"
                : estadoGuardado === "pendiente"
                ? "Guardar"
                : estadoGuardado === "error"
                ? "Reintentar"
                : "Guardado"}
            </span>
          </button>
        </div>
      </div>

      {/* Área principal: Canvas + Panel lateral de configuración */}
      <div
        style={{
          display: "flex",
          gap: 10,
          alignItems: "stretch",
          position: "relative",
          height: "calc(100vh - 205px)",
          minHeight: 540,
        }}
      >
        {/* Canvas ReactFlow */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            background: "var(--paper, #0a0f1d)",
            border: "1px solid var(--line, #1f293d)",
            borderRadius: 14,
            overflow: "hidden",
            position: "relative",
          }}
        >
          <ReactFlow
            nodes={nodesRender}
            edges={edgesRender}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            onNodesChange={handleNodesChangeWrapped}
            onEdgesChange={handleEdgesChangeWrapped}
            onConnect={handleConnect}
            onNodeClick={(_, node) => {
              setSelectedNodeId(node.id);
              setSelectedEdgeId(null);
              setConectarDestinoId("");
            }}
            onEdgeClick={(_, edge) => {
              setSelectedEdgeId(edge.id);
              setSelectedNodeId(null);
            }}
            onPaneClick={() => {
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
            }}
            deleteKeyCode={["Delete", "Backspace"]}
            fitView
            fitViewOptions={{ padding: 0.18 }}
            minZoom={0.25}
            maxZoom={1.75}
            defaultEdgeOptions={{
              type: "financiero",
              markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
            }}
          >
            <Background color="var(--muted-line, #2e3e5c)" gap={20} size={1.2} />
            <Controls showInteractive={false} />
            {!isMobile && (
              <MiniMap
                nodeColor={(n) => n.data?.color || "#64748b"}
                maskColor="rgba(10, 15, 29, 0.72)"
                style={{
                  background: "var(--card, #111827)",
                  border: "1px solid var(--line, #1f293d)",
                  borderRadius: 8,
                }}
              />
            )}
          </ReactFlow>

          {/* Pista sutil cuando no hay nodo seleccionado */}
          {!selectedNode && !selectedEdge && (
            <div
              style={{
                position: "absolute",
                bottom: 12,
                left: "50%",
                transform: "translateX(-50%)",
                background: "var(--card, #111827)",
                border: "1px solid var(--line, #1f293d)",
                borderRadius: 99,
                padding: "5px 14px",
                fontSize: 11.5,
                color: "var(--ink-soft, #94a3b8)",
                boxShadow: "0 4px 16px rgba(0,0,0,0.3)",
                pointerEvents: "none",
                whiteSpace: "nowrap",
              }}
            >
              Toca un nodo para configurarlo · Arrastra los puntos para conectar
            </div>
          )}
        </div>

        {/* Panel de configuración de nodo o conexión */}
        {(selectedNode || selectedEdge) && (
          <div
            style={
              isMobile
                ? {
                    position: "fixed",
                    inset: "auto 10px 76px 10px",
                    maxHeight: "62vh",
                    zIndex: 120,
                    background: "var(--card, #111827)",
                    border: "1px solid var(--line, #1f293d)",
                    borderRadius: 14,
                    padding: 14,
                    overflowY: "auto",
                    boxShadow: "0 18px 48px rgba(0,0,0,0.55)",
                  }
                : {
                    width: 320,
                    flexShrink: 0,
                    background: "var(--card, #111827)",
                    border: "1px solid var(--line, #1f293d)",
                    borderRadius: 14,
                    padding: 14,
                    overflowY: "auto",
                  }
            }
          >
            {selectedEdge && !selectedNode && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5, fontWeight: 700 }}>
                    <Link2 size={15} style={{ color: "var(--sage, #38bdf8)" }} /> Conexión
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEdgeId(null)}
                    style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer" }}
                  >
                    <X size={16} />
                  </button>
                </div>

                <div style={{ fontSize: 12, color: "var(--ink-soft)", background: "var(--paper)", padding: "8px 10px", borderRadius: 8, border: "1px solid var(--line)" }}>
                  <strong style={{ color: "var(--ink)" }}>
                    {nodes.find((n) => n.id === selectedEdge.source)?.data?.label || "Origen"}
                  </strong>
                  {" → "}
                  <strong style={{ color: "var(--ink)" }}>
                    {nodes.find((n) => n.id === selectedEdge.target)?.data?.label || "Destino"}
                  </strong>
                  <div className="despensa-mono" style={{ marginTop: 4, color: "var(--sage)", fontWeight: 700 }}>
                    Fluye: {formatMoneyRD(calculo.edgeFlows.get(selectedEdge.id)?.monto || 0)}
                  </div>
                </div>

                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>Etiqueta opcional</span>
                  <input
                    value={selectedEdge.data?.etiqueta || ""}
                    onChange={(e) => actualizarArista(selectedEdge.id, { etiqueta: e.target.value })}
                    placeholder="Ej. Prioridad 1"
                    style={inputStyle}
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>
                    Reparto manual % (opcional, si el nodo divide ramas)
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={selectedEdge.data?.porcentaje || ""}
                    onChange={(e) => actualizarArista(selectedEdge.id, { porcentaje: Number(e.target.value) || 0 })}
                    placeholder="Automático según regla del destino"
                    style={inputStyle}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => eliminarArista(selectedEdge.id)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "8px 12px",
                    fontSize: 12.5,
                    fontWeight: 600,
                    background: "rgba(239,68,68,0.14)",
                    color: "#ef4444",
                    border: "1px solid rgba(239,68,68,0.35)",
                    borderRadius: 8,
                    cursor: "pointer",
                  }}
                >
                  <Trash2 size={14} /> Quitar conexión
                </button>
              </div>
            )}

            {selectedNode && tipoInfoSel && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <span
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 7,
                        background: `${selectedNode.data.color || tipoInfoSel.color}22`,
                        color: selectedNode.data.color || tipoInfoSel.color,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {React.createElement(ICONOS_TIPO[selectedNode.data.tipo] || Layers, { size: 14 })}
                    </span>
                    <span style={{ fontSize: 13.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      Configurar nodo
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedNodeId(null)}
                    style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer" }}
                  >
                    <X size={16} />
                  </button>
                </div>

                {/* Resumen en vivo del nodo */}
                {selectedNodeCalc && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 6,
                      padding: 9,
                      borderRadius: 10,
                      background: "var(--paper, #0a0f1d)",
                      border: "1px solid var(--line, #1f293d)",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 10, color: "var(--ink-soft)" }}>Entra</div>
                      <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 700 }}>
                        {formatMoneyRD(selectedNodeCalc.entrada)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: "var(--ink-soft)" }}>
                        {selectedNode.data.tipo === "ingreso" ? "Pasa al flujo" : "Asigna"}
                      </div>
                      <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 700, color: selectedNode.data.color || tipoInfoSel.color }}>
                        {formatMoneyRD(selectedNode.data.tipo === "ingreso" ? selectedNodeCalc.salida : selectedNodeCalc.asignado)}
                      </div>
                    </div>
                    {selectedNode.data.tipo !== "ingreso" && (
                      <>
                        <div>
                          <div style={{ fontSize: 10, color: "var(--ink-soft)" }}>Pasa abajo</div>
                          <div className="despensa-mono" style={{ fontSize: 12, fontWeight: 600 }}>
                            {formatMoneyRD(selectedNodeCalc.salida)}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: "var(--ink-soft)" }}>
                            {selectedNodeCalc.deficit > 0.5 ? "Déficit" : "% del ingreso"}
                          </div>
                          <div
                            className="despensa-mono"
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: selectedNodeCalc.deficit > 0.5 ? "#ef4444" : "var(--ink-soft)",
                            }}
                          >
                            {selectedNodeCalc.deficit > 0.5
                              ? `-${formatMoneyRD(selectedNodeCalc.deficit)}`
                              : `${Math.round(selectedNodeCalc.pctIngreso || 0)}%`}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Nombre */}
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>Nombre</span>
                  <input
                    value={selectedNode.data.label || ""}
                    onChange={(e) => actualizarNodo(selectedNode.id, { label: e.target.value })}
                    style={inputStyle}
                  />
                </label>

                {/* Tipo */}
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>Tipo</span>
                  <select
                    value={selectedNode.data.tipo || "custom"}
                    onChange={(e) => {
                      const nextTipo = e.target.value;
                      const info = TIPOS_NODO[nextTipo] || TIPOS_NODO.custom;
                      actualizarNodo(selectedNode.id, {
                        tipo: nextTipo,
                        color: info.color,
                        modoCalculo: info.defaultModo,
                        basePorcentaje: info.defaultBase,
                      });
                    }}
                    style={inputStyle}
                  >
                    {LISTA_TIPOS_NODO.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Color */}
                <div>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)", display: "block", marginBottom: 5 }}>
                    Color
                  </span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {PALETA_COLORES_NODO.map((c) => {
                      const activo = (selectedNode.data.color || tipoInfoSel.color) === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => actualizarNodo(selectedNode.id, { color: c })}
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: "50%",
                            background: c,
                            border: activo ? "2.5px solid var(--ink)" : "1.5px solid transparent",
                            cursor: "pointer",
                            boxShadow: activo ? `0 0 0 2px ${c}55` : "none",
                          }}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Modo de cálculo */}
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>Cómo calcular el monto</span>
                  <select
                    value={selectedNode.data.modoCalculo || tipoInfoSel.defaultModo}
                    onChange={(e) => actualizarNodo(selectedNode.id, { modoCalculo: e.target.value })}
                    style={inputStyle}
                  >
                    {selectedNode.data.tipo === "ingreso" ? (
                      <>
                        <option value="auto">Automático (fuentes de ingreso)</option>
                        <option value="fijo">Monto fijo manual</option>
                      </>
                    ) : (
                      <>
                        <option value="porcentaje">Porcentaje (%)</option>
                        <option value="fijo">Monto fijo (RD$)</option>
                        <option value="auto">Automático (datos reales del app)</option>
                        <option value="remanente">Remanente (lo que sobre)</option>
                      </>
                    )}
                  </select>
                </label>

                {selectedNode.data.modoCalculo === "porcentaje" && selectedNode.data.tipo !== "ingreso" && (
                  <div style={{ display: "grid", gridTemplateColumns: "92px 1fr", gap: 8 }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>%</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={selectedNode.data.valor ?? 0}
                        onChange={(e) => actualizarNodo(selectedNode.id, { valor: Number(e.target.value) || 0 })}
                        style={inputStyle}
                      />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>Calcular sobre</span>
                      <select
                        value={selectedNode.data.basePorcentaje || "entrada"}
                        onChange={(e) => actualizarNodo(selectedNode.id, { basePorcentaje: e.target.value })}
                        style={inputStyle}
                      >
                        <option value="ingreso_total">Ingreso total</option>
                        <option value="entrada">Flujo que entra</option>
                      </select>
                    </label>
                  </div>
                )}

                {selectedNode.data.modoCalculo === "fijo" && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 110px", gap: 8 }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>Monto (RD$)</span>
                      <input
                        type="number"
                        min="0"
                        step="100"
                        value={selectedNode.data.montoFijo ?? 0}
                        onChange={(e) => actualizarNodo(selectedNode.id, { montoFijo: Number(e.target.value) || 0 })}
                        style={inputStyle}
                      />
                    </label>
                    {selectedNode.data.tipo !== "ingreso" && (
                      <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>Base</span>
                        <select
                          value={selectedNode.data.periodoMonto || "mensual"}
                          onChange={(e) => actualizarNodo(selectedNode.id, { periodoMonto: e.target.value })}
                          style={inputStyle}
                        >
                          <option value="mensual">Mensual</option>
                          <option value="actual">Por periodo</option>
                        </select>
                      </label>
                    )}
                  </div>
                )}

                {/* Vínculos con módulos reales */}
                {selectedNode.data.tipo === "ingreso" && selectedNode.data.modoCalculo === "auto" && contexto.fuentesItems.length > 0 && (
                  <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>Fuente de ingreso</span>
                    <select
                      value={selectedNode.data.fuenteId || ""}
                      onChange={(e) => actualizarNodo(selectedNode.id, { fuenteId: e.target.value })}
                      style={inputStyle}
                    >
                      <option value="">Todas las fuentes activas ({formatMoneyRD(contexto.ingresoAuto)})</option>
                      {contexto.fuentesItems.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.nombre} ({formatMoneyRD(f.monto)})
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {selectedNode.data.tipo === "ahorro" && (
                  <>
                    {metasAhorro.length > 0 && (
                      <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>Vincular a meta (opcional)</span>
                        <select
                          value={selectedNode.data.metaId || ""}
                          onChange={(e) => actualizarNodo(selectedNode.id, { metaId: e.target.value })}
                          style={inputStyle}
                        >
                          <option value="">Sin vincular</option>
                          {metasAhorro.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.nombre}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {cuentas.length > 0 && (
                      <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>Cuenta destino (opcional)</span>
                        <select
                          value={selectedNode.data.cuentaId || ""}
                          onChange={(e) => actualizarNodo(selectedNode.id, { cuentaId: e.target.value })}
                          style={inputStyle}
                        >
                          <option value="">Sin vincular</option>
                          {cuentas.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombre || c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </>
                )}

                {selectedNode.data.tipo === "deuda" && selectedNode.data.modoCalculo === "auto" && contexto.deudasItems.length > 0 && (
                  <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>Deuda vinculada</span>
                    <select
                      value={selectedNode.data.deudaId || ""}
                      onChange={(e) => actualizarNodo(selectedNode.id, { deudaId: e.target.value })}
                      style={inputStyle}
                    >
                      <option value="">Todas las deudas ({formatMoneyRD(contexto.deudasAuto)})</option>
                      {contexto.deudasItems.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.nombre} ({formatMoneyRD(d.monto)})
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {/* Notas */}
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>Nota</span>
                  <textarea
                    rows={2}
                    value={selectedNode.data.nota || ""}
                    onChange={(e) => actualizarNodo(selectedNode.id, { nota: e.target.value })}
                    placeholder="Detalle opcional de esta regla…"
                    style={{ ...inputStyle, resize: "vertical" }}
                  />
                </label>

                {/* Conexiones rápidas (mobile-friendly) */}
                <div style={{ borderTop: "1px solid var(--line, #1f293d)", paddingTop: 10 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 6 }}>
                    Conexiones
                  </div>
                  {nodosParaConectar.length > 0 && (
                    <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                      <select
                        value={conectarDestinoId}
                        onChange={(e) => setConectarDestinoId(e.target.value)}
                        style={{ ...inputStyle, flex: 1, fontSize: 12 }}
                      >
                        <option value="">Conectar salida con…</option>
                        {nodosParaConectar.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.data?.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!conectarDestinoId}
                        onClick={() => {
                          if (!conectarDestinoId) return;
                          handleConnect({ source: selectedNode.id, target: conectarDestinoId });
                          setConectarDestinoId("");
                        }}
                        style={{
                          padding: "0 11px",
                          fontSize: 12,
                          fontWeight: 600,
                          borderRadius: 8,
                          border: "none",
                          background: conectarDestinoId ? "var(--sage, #38bdf8)" : "var(--line)",
                          color: conectarDestinoId ? "#0b1220" : "var(--ink-soft)",
                          cursor: conectarDestinoId ? "pointer" : "not-allowed",
                        }}
                      >
                        +
                      </button>
                    </div>
                  )}

                  {conexionesNodo.entrantes.length === 0 && conexionesNodo.salientes.length === 0 ? (
                    <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Sin conexiones aún.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {conexionesNodo.entrantes.map((e) => (
                        <div key={e.id} style={chipConexionStyle}>
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            ← {nodes.find((n) => n.id === e.source)?.data?.label || "Origen"}
                          </span>
                          <button type="button" onClick={() => eliminarArista(e.id)} style={btnMiniX}>
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                      {conexionesNodo.salientes.map((e) => (
                        <div key={e.id} style={chipConexionStyle}>
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            → {nodes.find((n) => n.id === e.target)?.data?.label || "Destino"}
                          </span>
                          <button type="button" onClick={() => eliminarArista(e.id)} style={btnMiniX}>
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Acciones finales */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: "1px solid var(--line, #1f293d)", paddingTop: 10 }}>
                  {tipoInfoSel.tabDestino && onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate(tipoInfoSel.tabDestino)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                        padding: "7px 10px",
                        fontSize: 12,
                        fontWeight: 600,
                        background: "var(--paper)",
                        color: "var(--ink)",
                        border: "1px solid var(--line)",
                        borderRadius: 8,
                        cursor: "pointer",
                      }}
                    >
                      <ExternalLink size={13} /> Abrir módulo de {tipoInfoSel.label}
                    </button>
                  )}
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => duplicarNodo(selectedNode.id)}
                      style={{
                        flex: 1,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 5,
                        padding: "7px 10px",
                        fontSize: 12,
                        fontWeight: 500,
                        background: "var(--paper)",
                        color: "var(--ink)",
                        border: "1px solid var(--line)",
                        borderRadius: 8,
                        cursor: "pointer",
                      }}
                    >
                      <Copy size={13} /> Duplicar
                    </button>
                    <button
                      type="button"
                      onClick={() => eliminarNodo(selectedNode.id)}
                      style={{
                        flex: 1,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 5,
                        padding: "7px 10px",
                        fontSize: 12,
                        fontWeight: 600,
                        background: "rgba(239,68,68,0.12)",
                        color: "#ef4444",
                        border: "1px solid rgba(239,68,68,0.3)",
                        borderRadius: 8,
                        cursor: "pointer",
                      }}
                    >
                      <Trash2 size={13} /> Eliminar
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const inputStyle = {
  width: "100%",
  padding: "7px 9px",
  fontSize: 12.5,
  borderRadius: 8,
  border: "1px solid var(--line, #1f293d)",
  background: "var(--paper, #0a0f1d)",
  color: "var(--ink, #f8fafc)",
  outline: "none",
};

const chipConexionStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 6,
  padding: "4px 8px",
  borderRadius: 7,
  background: "var(--paper, #0a0f1d)",
  border: "1px solid var(--line, #1f293d)",
  fontSize: 11.5,
};

const btnMiniX = {
  background: "transparent",
  border: "none",
  color: "var(--ink-soft, #94a3b8)",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  padding: 2,
};

export default function FlujoEditor(props) {
  return (
    <ReactFlowProvider>
      <FlujoEditorInner {...props} />
    </ReactFlowProvider>
  );
}
