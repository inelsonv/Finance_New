import { calcularDeduccionesLey } from "./deduccionesLey";

export const TIPOS_NODO = {
  ingreso: {
    id: "ingreso",
    label: "Ingreso",
    color: "#10b981",
    bgSoft: "rgba(16, 185, 129, 0.14)",
    descripcion: "Dinero neto que entra al flujo (salario, negocio o monto fijo).",
    defaultModo: "auto",
    defaultBase: "ingreso_total",
    defaultValor: 0,
    tabDestino: "ingresos",
  },
  diezmo: {
    id: "diezmo",
    label: "Diezmo",
    color: "#f59e0b",
    bgSoft: "rgba(245, 158, 11, 0.14)",
    descripcion: "Porcentaje o monto apartado para diezmo o generosidad.",
    defaultModo: "porcentaje",
    defaultBase: "ingreso_total",
    defaultValor: 10,
    tabDestino: "presupuesto-mensual",
  },
  ahorro: {
    id: "ahorro",
    label: "Ahorro",
    color: "#0ea5e9",
    bgSoft: "rgba(14, 165, 233, 0.14)",
    descripcion: "Fondo de emergencia, metas de ahorro o ahorro automático.",
    defaultModo: "porcentaje",
    defaultBase: "entrada",
    defaultValor: 15,
    tabDestino: "ahorro",
  },
  fijo: {
    id: "fijo",
    label: "Gastos Fijos",
    color: "#f97316",
    bgSoft: "rgba(249, 115, 22, 0.14)",
    descripcion: "Vivienda, servicios, internet, energía, colegio y compromisos fijos.",
    defaultModo: "auto",
    defaultBase: "entrada",
    defaultValor: 35,
    tabDestino: "presupuesto-mensual",
  },
  variable: {
    id: "variable",
    label: "Gastos Variables",
    color: "#8b5cf6",
    bgSoft: "rgba(139, 92, 246, 0.14)",
    descripcion: "Alimentación, combustible, compras del día a día y ocio.",
    defaultModo: "auto",
    defaultBase: "entrada",
    defaultValor: 20,
    tabDestino: "presupuesto-categoria-gasto",
  },
  deuda: {
    id: "deuda",
    label: "Deudas",
    color: "#ef4444",
    bgSoft: "rgba(239, 68, 68, 0.14)",
    descripcion: "Cuotas de préstamos y pagos mínimos o totales de tarjetas.",
    defaultModo: "auto",
    defaultBase: "entrada",
    defaultValor: 20,
    tabDestino: "prestamos",
  },
  inversion: {
    id: "inversion",
    label: "Inversión",
    color: "#14b8a6",
    bgSoft: "rgba(20, 184, 166, 0.14)",
    descripcion: "Capital destinado a crecer tu patrimonio a mediano y largo plazo.",
    defaultModo: "remanente",
    defaultBase: "entrada",
    defaultValor: 10,
    tabDestino: "activos",
  },
  custom: {
    id: "custom",
    label: "Personalizado",
    color: "#6366f1",
    bgSoft: "rgba(99, 102, 241, 0.14)",
    descripcion: "Nodo flexible para cualquier categoría, fondo o meta propia.",
    defaultModo: "porcentaje",
    defaultBase: "entrada",
    defaultValor: 5,
    tabDestino: null,
  },
};

export const PALETA_COLORES_NODO = [
  "#10b981",
  "#0ea5e9",
  "#6366f1",
  "#8b5cf6",
  "#14b8a6",
  "#f59e0b",
  "#f97316",
  "#ef4444",
  "#ec4899",
  "#64748b",
];

export const LISTA_TIPOS_NODO = Object.values(TIPOS_NODO);

export function formatMoneyRD(amount) {
  const n = Number(amount) || 0;
  const sign = n < 0 ? "-" : "";
  return `${sign}RD$${Math.abs(n).toLocaleString("es-DO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

export function generarIdNodo(tipo = "nodo") {
  return `${tipo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Calcula los montos reales mensuales/quincenales desde los datos del app
 * para que los nodos en modo "auto" reflejen la economía real del usuario.
 */
export function calcularContextoFinanciero({
  fuentesIngreso = [],
  categoriasGasto = [],
  movimientos = [],
  presupuesto = {},
  prestamos = [],
  tarjetas = [],
  metasAhorro = [],
  diezmoConfig = {},
  ahorroAutoConfig = {},
  tipoCambio = 60,
  vistaPeriodo = "mensual",
}) {
  const factorPeriodo = vistaPeriodo === "quincenal" ? 0.5 : 1;
  const now = new Date();
  const mesIndex = now.getMonth();
  const mesStr = `${now.getFullYear()}-${String(mesIndex + 1).padStart(2, "0")}`;
  const rateUSD = Number(tipoCambio) > 0 ? Number(tipoCambio) : 60;

  // 1. Ingresos netos
  let ingresoMensual = 0;
  const fuentesItems = [];

  (fuentesIngreso || []).forEach((f) => {
    if (f.estado === "Inactivo" || f.estado === "inactivo") return;
    const raw = Number(f.montoEsperado ?? f.monto ?? f.montoNeto ?? f.salario) || 0;
    if (raw <= 0) return;

    const freq = f.frecuencia || "Mensual";
    let factorMensual = 1;
    if (/quincenal/i.test(freq)) factorMensual = 2;
    else if (/semanal/i.test(freq)) factorMensual = 52 / 12;
    else if (/anual/i.test(freq)) factorMensual = 1 / 12;
    else if (/único|unico/i.test(freq)) factorMensual = 0;

    const brutoMensual = raw * factorMensual;
    const netoMensual = f.aplicaDeduccionesLey
      ? calcularDeduccionesLey(brutoMensual).neto
      : brutoMensual;

    ingresoMensual += netoMensual;
    fuentesItems.push({
      id: f.id,
      nombre: f.nombre || "Ingreso",
      monto: netoMensual * factorPeriodo,
      montoMensual: netoMensual,
      frecuencia: freq,
    });
  });

  if (ingresoMensual === 0) {
    let movsIngreso = (movimientos || []).filter(
      (m) => m.type === "Ingreso" && (m.date || "").startsWith(mesStr)
    );
    if (movsIngreso.length === 0) {
      movsIngreso = (movimientos || []).filter((m) => m.type === "Ingreso").slice(0, 10);
    }
    movsIngreso.forEach((m) => {
      const amt = Number(m.amount) || 0;
      if (amt > 0) {
        ingresoMensual += amt;
        fuentesItems.push({
          id: m.id,
          nombre: m.note || m.concept || m.category || "Ingreso registrado",
          monto: amt * factorPeriodo,
          montoMensual: amt,
          frecuencia: "Mensual",
        });
      }
    });
  }

  // 2. Gastos fijos y variables (desde presupuesto o respaldo en movimientos)
  const sumaCategoria = (cat) => {
    const q1 = Number(presupuesto?.[cat.nombre]?.[String(mesIndex)]?.Q1) || 0;
    const q2 = Number(presupuesto?.[cat.nombre]?.[String(mesIndex)]?.Q2) || 0;
    let mensual = q1 + q2;
    if (mensual === 0) {
      mensual = (movimientos || [])
        .filter(
          (m) =>
            (m.type === "Gasto" || m.tipo === "Gasto") &&
            (m.category === cat.nombre || m.categoria === cat.nombre) &&
            (m.date || "").startsWith(mesStr)
        )
        .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);
    }
    return mensual;
  };

  let fijosMensual = 0;
  const fijosItems = [];
  let variablesMensual = 0;
  const variablesItems = [];

  (categoriasGasto || []).forEach((c) => {
    const nombre = c.nombre || "";
    const esFijo =
      c.clasificacion === "Fijo" ||
      c.clasificacion === "Necesario" ||
      /fijo|renta|alquiler|casa|luz|agua|internet|telefono|colegio|seguro/i.test(nombre);
    const esVariable =
      !esFijo &&
      (c.clasificacion === "Variable" ||
        c.clasificacion === "Deseo" ||
        /variable|combustible|gasolina|supermercado|comida|alimentos|salidas|ocio/i.test(nombre));

    const mensual = sumaCategoria(c);
    if (esFijo) {
      fijosMensual += mensual;
      if (mensual > 0) {
        fijosItems.push({ id: c.id || nombre, nombre, monto: mensual * factorPeriodo });
      }
    } else if (esVariable) {
      variablesMensual += mensual;
      if (mensual > 0) {
        variablesItems.push({ id: c.id || nombre, nombre, monto: mensual * factorPeriodo });
      }
    }
  });

  // 3. Deudas (préstamos + tarjetas)
  let cuotasMensual = 0;
  const deudasItems = [];

  (prestamos || []).forEach((p) => {
    const cuota = Number(p.cuota) || 0;
    const saldo = Number(p.capitalPendiente ?? p.montoPrestado) || 0;
    if (cuota <= 0 && saldo <= 0) return;
    cuotasMensual += cuota;
    deudasItems.push({
      id: p.id,
      tipo: "prestamo",
      nombre: p.nombre || p.numero || "Préstamo",
      monto: cuota * factorPeriodo,
      montoMensual: cuota,
      saldo,
    });
  });

  (tarjetas || []).forEach((t) => {
    const balDOP = Number(t.saldoActual ?? t.balance) || 0;
    const balUSD = Number(t.saldoActualUSD) || 0;
    const totalBal = balDOP + (balUSD > 0 ? balUSD * rateUSD : 0);
    const pago = Number(t.pagoMinimo) || (totalBal > 0 ? totalBal * 0.1 : 0);
    if (totalBal <= 0 && pago <= 0) return;
    cuotasMensual += pago;
    deudasItems.push({
      id: t.id,
      tipo: "tarjeta",
      nombre: t.nombre || "Tarjeta",
      monto: pago * factorPeriodo,
      montoMensual: pago,
      saldo: totalBal,
    });
  });

  // 4. Diezmo & Ahorro config
  const diezmoPct = Number(diezmoConfig?.porcentaje) > 0 ? Number(diezmoConfig.porcentaje) : 10;
  const ahorroPct =
    Number(ahorroAutoConfig?.porcentaje) > 0 ? Number(ahorroAutoConfig.porcentaje) : 15;
  const ahorroFijo = Number(ahorroAutoConfig?.montoFijo) || 0;

  return {
    vistaPeriodo,
    factorPeriodo,
    ingresoAuto: ingresoMensual * factorPeriodo,
    ingresoMensual,
    fuentesItems,
    fijosAuto: fijosMensual * factorPeriodo,
    fijosItems,
    variablesAuto: variablesMensual * factorPeriodo,
    variablesItems,
    deudasAuto: cuotasMensual * factorPeriodo,
    deudasItems,
    diezmoPct,
    diezmoActivo: Boolean(diezmoConfig?.activo),
    ahorroPct,
    ahorroFijo,
    ahorroActivo: Boolean(ahorroAutoConfig?.activo),
    metasAhorro: metasAhorro || [],
  };
}

/**
 * Calcula cuánto entra, asigna y sale por cada nodo y arista siguiendo las
 * conexiones definidas por el usuario (en orden topológico desde los ingresos).
 */
export function calcularFlujoNodos(nodes = [], edges = [], contexto = {}) {
  const factorPeriodo = contexto.factorPeriodo ?? 1;
  const nodeMap = new Map();
  nodes.forEach((n) => nodeMap.set(n.id, n));

  const incomingByNode = new Map();
  const outgoingByNode = new Map();
  nodes.forEach((n) => {
    incomingByNode.set(n.id, []);
    outgoingByNode.set(n.id, []);
  });

  edges.forEach((e) => {
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target) || e.source === e.target) return;
    outgoingByNode.get(e.source).push(e);
    incomingByNode.get(e.target).push(e);
  });

  // Ordenar aristas salientes según posición vertical/horizontal del nodo destino
  // para que la asignación en cascada sea predecible e intuitiva.
  outgoingByNode.forEach((list) => {
    list.sort((a, b) => {
      const na = nodeMap.get(a.target);
      const nb = nodeMap.get(b.target);
      const pa = (na?.position?.x ?? 0) + (na?.position?.y ?? 0) * 0.25;
      const pb = (nb?.position?.x ?? 0) + (nb?.position?.y ?? 0) * 0.25;
      return pa - pb;
    });
  });

  // Orden topológico (Kahn)
  const inDegree = new Map();
  nodes.forEach((n) => inDegree.set(n.id, (incomingByNode.get(n.id) || []).length));

  const queue = [];
  nodes.forEach((n) => {
    if (inDegree.get(n.id) === 0) queue.push(n.id);
  });

  const order = [];
  while (queue.length > 0) {
    const id = queue.shift();
    order.push(id);
    for (const e of outgoingByNode.get(id) || []) {
      const next = (inDegree.get(e.target) || 1) - 1;
      inDegree.set(e.target, next);
      if (next === 0) queue.push(e.target);
    }
  }
  // Incluir cualquier nodo en caso de ciclo accidental
  nodes.forEach((n) => {
    if (!order.includes(n.id)) order.push(n.id);
  });

  const calcularMontoAutoNodo = (node) => {
    const d = node.data || {};
    const tipo = d.tipo || "custom";

    if (tipo === "ingreso") {
      if (d.fuenteId) {
        const f = (contexto.fuentesItems || []).find((it) => it.id === d.fuenteId);
        if (f) return f.monto;
      }
      return Number(contexto.ingresoAuto) || 0;
    }
    if (tipo === "diezmo") {
      const pct = Number(d.valor) > 0 ? Number(d.valor) : Number(contexto.diezmoPct) || 10;
      return (totalIngresoRaiz * pct) / 100;
    }
    if (tipo === "fijo") {
      return Number(contexto.fijosAuto) || 0;
    }
    if (tipo === "variable") {
      return Number(contexto.variablesAuto) || 0;
    }
    if (tipo === "deuda") {
      if (d.deudaId) {
        const item = (contexto.deudasItems || []).find((it) => it.id === d.deudaId);
        if (item) return item.monto;
      }
      return Number(contexto.deudasAuto) || 0;
    }
    if (tipo === "ahorro") {
      if (contexto.ahorroFijo > 0) return contexto.ahorroFijo * factorPeriodo;
      const pct = Number(d.valor) > 0 ? Number(d.valor) : Number(contexto.ahorroPct) || 15;
      return (totalIngresoRaiz * pct) / 100;
    }
    return 0;
  };

  // Paso 1: calcular ingreso total raíz para nodos que usan "% del ingreso total"
  let totalIngresoRaiz = 0;
  nodes.forEach((n) => {
    const d = n.data || {};
    if (d.tipo === "ingreso" || d.role === "ingreso") {
      if (d.modoCalculo === "fijo") {
        totalIngresoRaiz += (Number(d.montoFijo) || 0) * factorPeriodo;
      } else {
        if (d.fuenteId) {
          const f = (contexto.fuentesItems || []).find((it) => it.id === d.fuenteId);
          totalIngresoRaiz += f ? f.monto : 0;
        } else {
          totalIngresoRaiz += Number(contexto.ingresoAuto) || 0;
        }
      }
    }
  });

  // Paso 2: propagar montos nodo por nodo y edge por edge
  const edgeFlowMap = new Map();
  const nodeResultMap = new Map();

  const calcularRequerido = (node, entrada) => {
    const d = node.data || {};
    const modo = d.modoCalculo || TIPOS_NODO[d.tipo || "custom"]?.defaultModo || "porcentaje";
    const base = d.basePorcentaje || TIPOS_NODO[d.tipo || "custom"]?.defaultBase || "entrada";
    const valor = Math.max(0, Number(d.valor) || 0);

    if (modo === "fijo") {
      const montoBase = Math.max(0, Number(d.montoFijo) || 0);
      return d.periodoMonto === "actual" ? montoBase : montoBase * factorPeriodo;
    }
    if (modo === "porcentaje") {
      const ref = base === "ingreso_total" ? totalIngresoRaiz : entrada;
      return (ref * valor) / 100;
    }
    if (modo === "auto") {
      return calcularMontoAutoNodo(node);
    }
    // "remanente" se resuelve usando el pool disponible
    return null;
  };

  for (const id of order) {
    const node = nodeMap.get(id);
    if (!node) continue;
    const d = node.data || {};
    const esIngreso = d.tipo === "ingreso" || d.role === "ingreso";
    const inEdges = incomingByNode.get(id) || [];
    const outEdges = outgoingByNode.get(id) || [];

    let entrada = 0;
    let asignado = 0;
    let salida = 0;
    let deficit = 0;

    if (esIngreso) {
      const ingresoNodo =
        d.modoCalculo === "fijo"
          ? (Number(d.montoFijo) || 0) * factorPeriodo
          : calcularMontoAutoNodo(node);
      entrada = ingresoNodo;
      // Si tiene aristas salientes, el ingreso pasa todo hacia abajo
      asignado = outEdges.length === 0 ? ingresoNodo : 0;
      salida = outEdges.length > 0 ? ingresoNodo : 0;
    } else {
      entrada = inEdges.reduce((s, e) => s + (edgeFlowMap.get(e.id)?.monto || 0), 0);

      // Si el padre ya envió exactamente un flujo asignado a este nodo, lo usamos;
      // para nodos de hoja (sin hijos) el monto asignado es el flujo que reciben o su regla.
      const requerido = calcularRequerido(node, entrada);

      if (d.modoCalculo === "remanente") {
        asignado = Math.max(0, entrada);
        salida = outEdges.length > 0 ? asignado : 0;
      } else {
        const meta = Math.max(0, requerido ?? 0);
        if (outEdges.length === 0) {
          // Nodo terminal (hoja): muestra su meta/asignación y si tiene déficit respecto a lo que llegó
          asignado = meta;
          salida = 0;
          deficit = Math.max(0, meta - entrada);
        } else {
          // Nodo intermedio (ej. Ingreso -> Diezmo -> Gastos Fijos -> Ahorro):
          // retiene su asignación y pasa el sobrante aguas abajo
          asignado = meta;
          salida = Math.max(0, entrada - meta);
          deficit = Math.max(0, meta - entrada);
        }
      }
    }

    nodeResultMap.set(id, {
      entrada,
      asignado,
      salida,
      deficit,
      pctIngreso: totalIngresoRaiz > 0 ? (asignado / totalIngresoRaiz) * 100 : 0,
      pctEntrada: entrada > 0 ? (asignado / entrada) * 100 : 0,
      tieneHijos: outEdges.length > 0,
      tienePadres: inEdges.length > 0,
    });

    // Distribuir la salida del nodo entre sus aristas salientes
    if (outEdges.length === 1) {
      const e = outEdges[0];
      const targetNode = nodeMap.get(e.target);
      const targetEsRemanente = targetNode?.data?.modoCalculo === "remanente";
      const pct = totalIngresoRaiz > 0 ? (salida / totalIngresoRaiz) * 100 : 0;
      edgeFlowMap.set(e.id, {
        monto: salida,
        pctIngreso: pct,
        esRemanente: targetEsRemanente,
      });
    } else if (outEdges.length > 1) {
      // Múltiples ramas: repartir el pool entre hijos fijos/porcentaje/auto primero y el resto a remanentes
      let disponible = salida;
      const pendientesRemanente = [];
      const asignacionPorEdge = new Map();

      for (const e of outEdges) {
        const targetNode = nodeMap.get(e.target);
        if (!targetNode) continue;
        const td = targetNode.data || {};
        if (td.modoCalculo === "remanente") {
          pendientesRemanente.push(e);
          continue;
        }
        // Si la arista tiene un porcentaje manual definido, usarlo sobre la salida
        const edgePct = Number(e.data?.porcentaje);
        let pide = 0;
        if (Number.isFinite(edgePct) && edgePct > 0) {
          pide = (salida * edgePct) / 100;
        } else {
          // Calcular según la regla propia del hijo usando el total de salida del padre
          const req = calcularRequerido(targetNode, salida);
          pide = Math.max(0, req ?? 0);
        }
        const entregado = Math.min(Math.max(disponible, 0), pide);
        // Si no alcanzó el dinero, el hijo igualmente verá su déficit al compararse con `pide`
        asignacionPorEdge.set(e.id, entregado);
        disponible = Math.max(0, disponible - pide);
      }

      if (pendientesRemanente.length > 0) {
        const cuotaResto = disponible / pendientesRemanente.length;
        for (const e of pendientesRemanente) {
          asignacionPorEdge.set(e.id, Math.max(0, cuotaResto));
        }
      }

      for (const e of outEdges) {
        const monto = asignacionPorEdge.get(e.id) || 0;
        const targetNode = nodeMap.get(e.target);
        edgeFlowMap.set(e.id, {
          monto,
          pctIngreso: totalIngresoRaiz > 0 ? (monto / totalIngresoRaiz) * 100 : 0,
          esRemanente: targetNode?.data?.modoCalculo === "remanente",
        });
      }
    }
  }

  // Totales globales: suma de asignaciones en todos los nodos no-ingreso (que retienen dinero)
  let totalAsignado = 0;
  let totalDeficit = 0;
  nodes.forEach((n) => {
    const d = n.data || {};
    const esIngreso = d.tipo === "ingreso" || d.role === "ingreso";
    if (esIngreso) return;
    const res = nodeResultMap.get(n.id);
    if (!res) return;
    // Para evitar doble conteo cuando un nodo remanente pasa dinero a otro nodo hijo,
    // solo sumamos al total comprometido los nodos que NO son meramente de paso remanente con hijos
    const esPasoRemanente = d.modoCalculo === "remanente" && res.tieneHijos;
    if (!esPasoRemanente) {
      totalAsignado += res.asignado;
    }
    if (res.deficit > 0) {
      totalDeficit += res.deficit;
    }
  });

  const disponibleSinAsignar = totalIngresoRaiz - totalAsignado;

  return {
    nodeResults: nodeResultMap,
    edgeFlows: edgeFlowMap,
    totalIngreso: totalIngresoRaiz,
    totalAsignado,
    disponible: disponibleSinAsignar,
    totalDeficit,
  };
}

/**
 * Crea un flujo inicial listo para usar con nodos conectados:
 * Ingreso -> Diezmo -> Ahorro -> Gastos Fijos -> Deudas -> Gastos Variables -> Excedente / Inversión
 */
export function crearFlujoInicial(contexto = {}, direccion = "TB") {
  const diezmoPct = Number(contexto.diezmoPct) > 0 ? Number(contexto.diezmoPct) : 10;
  const ahorroPct = Number(contexto.ahorroPct) > 0 ? Number(contexto.ahorroPct) : 15;

  const isLR = direccion === "LR";
  const pos = (col, row) =>
    isLR ? { x: col * 300 + 40, y: row * 190 + 60 } : { x: row * 280 + 80, y: col * 190 + 30 };

  const nodes = [
    {
      id: "node-ingreso",
      type: "financiero",
      position: isLR ? { x: 40, y: 180 } : { x: 300, y: 20 },
      data: {
        label: "Ingresos Netos",
        tipo: "ingreso",
        role: "ingreso",
        color: TIPOS_NODO.ingreso.color,
        modoCalculo: "auto",
        basePorcentaje: "ingreso_total",
        valor: 0,
        montoFijo: 0,
        nota: "Suma automática de tus fuentes de ingreso activas.",
      },
    },
    {
      id: "node-diezmo",
      type: "financiero",
      position: isLR ? pos(1, 0) : { x: 300, y: 210 },
      data: {
        label: "Diezmo",
        tipo: "diezmo",
        color: TIPOS_NODO.diezmo.color,
        modoCalculo: "porcentaje",
        basePorcentaje: "ingreso_total",
        valor: diezmoPct,
        montoFijo: 0,
        nota: "Se separa primero antes de los demás gastos.",
      },
    },
    {
      id: "node-fijos",
      type: "financiero",
      position: isLR ? pos(2, 0) : { x: 60, y: 420 },
      data: {
        label: "Gastos Fijos",
        tipo: "fijo",
        color: TIPOS_NODO.fijo.color,
        modoCalculo: contexto.fijosAuto > 0 ? "auto" : "porcentaje",
        basePorcentaje: "ingreso_total",
        valor: 35,
        montoFijo: 0,
        nota: "Vivienda, energía, agua, internet y servicios mensuales.",
      },
    },
    {
      id: "node-deudas",
      type: "financiero",
      position: isLR ? pos(2, 1) : { x: 340, y: 420 },
      data: {
        label: "Deudas y Cuotas",
        tipo: "deuda",
        color: TIPOS_NODO.deuda.color,
        modoCalculo: contexto.deudasAuto > 0 ? "auto" : "porcentaje",
        basePorcentaje: "ingreso_total",
        valor: 15,
        montoFijo: 0,
        nota: "Cuotas de préstamos y tarjetas.",
      },
    },
    {
      id: "node-variables",
      type: "financiero",
      position: isLR ? pos(2, 2) : { x: 620, y: 420 },
      data: {
        label: "Día a Día",
        tipo: "variable",
        color: TIPOS_NODO.variable.color,
        modoCalculo: contexto.variablesAuto > 0 ? "auto" : "porcentaje",
        basePorcentaje: "ingreso_total",
        valor: 20,
        montoFijo: 0,
        nota: "Alimentación, combustible y gastos variables.",
      },
    },
    {
      id: "node-ahorro",
      type: "financiero",
      position: isLR ? pos(3, 0.5) : { x: 180, y: 650 },
      data: {
        label: "Ahorro",
        tipo: "ahorro",
        color: TIPOS_NODO.ahorro.color,
        modoCalculo: "porcentaje",
        basePorcentaje: "ingreso_total",
        valor: ahorroPct,
        montoFijo: 0,
        nota: "Fondo de emergencia y metas personales.",
      },
    },
    {
      id: "node-inversion",
      type: "financiero",
      position: isLR ? pos(3, 1.8) : { x: 500, y: 650 },
      data: {
        label: "Excedente / Inversión",
        tipo: "inversion",
        color: TIPOS_NODO.inversion.color,
        modoCalculo: "remanente",
        basePorcentaje: "entrada",
        valor: 0,
        montoFijo: 0,
        nota: "Todo lo que queda disponible al final de la ruta.",
      },
    },
  ];

  const edges = [
    { id: "e-ing-diezmo", source: "node-ingreso", target: "node-diezmo", type: "financiero" },
    { id: "e-diezmo-fijos", source: "node-diezmo", target: "node-fijos", type: "financiero" },
    { id: "e-diezmo-deudas", source: "node-diezmo", target: "node-deudas", type: "financiero" },
    { id: "e-diezmo-var", source: "node-diezmo", target: "node-variables", type: "financiero" },
    { id: "e-diezmo-ahorro", source: "node-diezmo", target: "node-ahorro", type: "financiero" },
    { id: "e-diezmo-inv", source: "node-diezmo", target: "node-inversion", type: "financiero" },
  ];

  return { nodes, edges };
}

/**
 * Organiza automáticamente los nodos por niveles topológicos (BFS desde raíces).
 */
export function autoOrganizarNodos(nodes = [], edges = [], direccion = "TB") {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const inDegree = new Map(nodes.map((n) => [n.id, 0]));
  const adj = new Map(nodes.map((n) => [n.id, []]));

  edges.forEach((e) => {
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target) || e.source === e.target) return;
    adj.get(e.source).push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1);
  });

  const level = new Map();
  const queue = [];
  nodes.forEach((n) => {
    if (inDegree.get(n.id) === 0 || n.data?.tipo === "ingreso") {
      if (!level.has(n.id)) {
        level.set(n.id, 0);
        queue.push(n.id);
      }
    }
  });

  let idx = 0;
  while (idx < queue.length) {
    const u = queue[idx++];
    const lu = level.get(u) ?? 0;
    for (const v of adj.get(u) || []) {
      const nextLevel = Math.max(level.get(v) ?? 0, lu + 1);
      level.set(v, nextLevel);
      if (!queue.includes(v)) queue.push(v);
    }
  }

  nodes.forEach((n) => {
    if (!level.has(n.id)) level.set(n.id, 0);
  });

  const byLevel = new Map();
  nodes.forEach((n) => {
    const lv = level.get(n.id) ?? 0;
    if (!byLevel.has(lv)) byLevel.set(lv, []);
    byLevel.get(lv).push(n);
  });

  const maxCount = Math.max(1, ...Array.from(byLevel.values()).map((arr) => arr.length));
  const isLR = direccion === "LR";
  const spacingPrimary = isLR ? 320 : 215;
  const spacingSecondary = isLR ? 190 : 285;
  const totalBreadth = maxCount * spacingSecondary;

  return nodes.map((n) => {
    const lv = level.get(n.id) ?? 0;
    const group = byLevel.get(lv) || [n];
    const i = group.indexOf(n);
    const groupBreadth = group.length * spacingSecondary;
    const offset = (totalBreadth - groupBreadth) / 2;
    const primary = lv * spacingPrimary + 40;
    const secondary = offset + i * spacingSecondary + 40;
    return {
      ...n,
      position: isLR ? { x: primary, y: secondary } : { x: secondary, y: primary },
    };
  });
}

/**
 * Serializa nodos y aristas limpiando propiedades transitorias de ReactFlow / UI
 * antes de guardar en Firestore.
 */
export function serializarFlujo(nodes = [], edges = []) {
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      type: "financiero",
      position: {
        x: Math.round(Number(n.position?.x) || 0),
        y: Math.round(Number(n.position?.y) || 0),
      },
      data: {
        label: n.data?.label || "Nodo",
        tipo: n.data?.tipo || "custom",
        ...(n.data?.tipo === "ingreso" || n.data?.role ? { role: n.data?.tipo === "ingreso" ? "ingreso" : n.data.role } : {}),
        color: n.data?.color || TIPOS_NODO[n.data?.tipo || "custom"]?.color || "#6366f1",
        modoCalculo: n.data?.modoCalculo || TIPOS_NODO[n.data?.tipo || "custom"]?.defaultModo || "porcentaje",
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
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      type: "financiero",
      ...(e.data ? { data: { porcentaje: e.data.porcentaje ? Number(e.data.porcentaje) : 0, etiqueta: e.data.etiqueta || "" } } : {}),
    })),
  };
}
