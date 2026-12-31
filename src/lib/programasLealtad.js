import { normalizarEstadoPuntos, normalizarReglasPuntos } from "./tarjetaAfiliado";

export function normalizarTextoLealtad(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export const PLANTILLAS_LEALTAD = [
  {
    id: "millas_popular",
    label: "Millas Popular (Banco Popular)",
    nombre: "Millas Popular",
    unidad: "millas",
    tipoInstrumento: "tarjeta",
    monedaRegla: "USD",
    montoPorUnidad: 1,
    unidadesPorMonto: 1,
    valorPorUnidad: 0.6,
    aplicarEn: "consumo",
    redondeo: "floor",
    esGratis: false,
    entidadHint: "popular",
    notas: "Acumula 1 milla por cada US$1 consumido con tu tarjeta de crédito Banco Popular.",
  },
  {
    id: "bravisimo",
    label: "Club Bravísimo (Bravo · Gratis)",
    nombre: "Club Bravísimo",
    unidad: "puntos",
    tipoInstrumento: "membresia",
    monedaRegla: "DOP",
    montoPorUnidad: 100,
    unidadesPorMonto: 1,
    valorPorUnidad: 1,
    aplicarEn: "consumo",
    redondeo: "floor",
    esGratis: true,
    entidadHint: "bravo",
    notas: "Membresía gratuita de Supermercados Bravo: 1 punto por cada RD$100 (1 punto = RD$1).",
  },
];

export const UNIDADES_LEALTAD = [
  { id: "puntos", label: "Puntos (pts)" },
  { id: "millas", label: "Millas" },
  { id: "estrellas", label: "Estrellas" },
  { id: "cashback", label: "Cashback (RD$)" },
];

export function normalizarProgramaLealtad(raw) {
  if (!raw || typeof raw !== "object") return null;
  return {
    id: raw.id || "",
    nombre: String(raw.nombre || "").trim(),
    unidad: String(raw.unidad || "puntos").trim().toLowerCase(),
    entidadId: raw.entidadId || null,
    entidadName: String(raw.entidadName || "").trim(),
    entidadLogoUrl: String(raw.entidadLogoUrl || "").trim(),
    tipoInstrumento: ["tarjeta", "membresia", "entidad"].includes(raw.tipoInstrumento)
      ? raw.tipoInstrumento
      : "tarjeta",
    tarjetaId: raw.tarjetaId || null,
    tarjetaNombre: String(raw.tarjetaNombre || "").trim(),
    membresiaId: raw.membresiaId || null,
    membresiaNombre: String(raw.membresiaNombre || "").trim(),
    esGratis: Boolean(raw.esGratis),
    activo: raw.activo !== false,
    monedaRegla: raw.monedaRegla === "USD" ? "USD" : "DOP",
    montoPorUnidad: Math.max(0.01, Number(raw.montoPorUnidad) || 100),
    unidadesPorMonto: Math.max(0.01, Number(raw.unidadesPorMonto) || 1),
    valorPorUnidad: Math.max(0, Number(raw.valorPorUnidad) || 0),
    aplicarEn: ["consumo", "pago", "ambos"].includes(raw.aplicarEn) ? raw.aplicarEn : "consumo",
    redondeo: raw.redondeo === "round" ? "round" : "floor",
    saldo: Math.max(0, Number(raw.saldo) || 0),
    historial: Array.isArray(raw.historial) ? raw.historial : [],
    notas: String(raw.notas || "").trim(),
  };
}

/**
 * Calcula los puntos o millas que genera un monto bajo la configuración del plan.
 * Convierte automáticamente entre RD$ y US$ cuando la moneda del movimiento y la regla difieren.
 */
export function calcularPuntosLealtad(monto, monedaMovimiento, programaRaw, tasaUSD = 60) {
  const p = normalizarProgramaLealtad(programaRaw);
  if (!p || !p.activo) return 0;
  const amount = Number(monto) || 0;
  if (amount <= 0 || p.montoPorUnidad <= 0) return 0;

  const rate = Number(tasaUSD) > 0 ? Number(tasaUSD) : 60;
  const movEsUSD = monedaMovimiento === "USD";
  let montoEnMonedaRegla = amount;

  if (p.monedaRegla === "USD" && !movEsUSD) {
    montoEnMonedaRegla = amount / rate;
  } else if (p.monedaRegla === "DOP" && movEsUSD) {
    montoEnMonedaRegla = amount * rate;
  }

  const bloques = montoEnMonedaRegla / p.montoPorUnidad;
  const rawPuntos =
    p.redondeo === "round"
      ? Math.round(bloques * p.unidadesPorMonto * 100) / 100
      : Math.floor(bloques) * p.unidadesPorMonto;

  return Math.max(0, Math.round(rawPuntos * 100) / 100);
}

export function describirReglaLealtad(programaRaw) {
  const p = normalizarProgramaLealtad(programaRaw);
  if (!p) return "";
  const simbolo = p.monedaRegla === "USD" ? "US$" : "RD$";
  const montoFmt = Number(p.montoPorUnidad).toLocaleString("es", {
    maximumFractionDigits: 2,
  });
  const unidadesFmt = Number(p.unidadesPorMonto).toLocaleString("es", {
    maximumFractionDigits: 2,
  });
  const unidadLabel = etiquetaUnidadLealtad(p.unidadesPorMonto, p.unidad);
  return `${unidadesFmt} ${unidadLabel} por cada ${simbolo}${montoFmt}`;
}

export function etiquetaUnidadLealtad(cantidad, unidad = "puntos") {
  const n = Math.abs(Number(cantidad) || 0);
  const u = String(unidad || "puntos").trim().toLowerCase();
  if (u === "millas") return n === 1 ? "milla" : "millas";
  if (u === "estrellas") return n === 1 ? "estrella" : "estrellas";
  if (u === "cashback") return "RD$";
  return n === 1 ? "pt" : "pts";
}

export function formatearSaldoLealtad(cantidad, unidad = "puntos") {
  const val = Number(cantidad) || 0;
  const numStr = val.toLocaleString("es", {
    minimumFractionDigits: Number.isInteger(val) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  const u = String(unidad || "puntos").trim().toLowerCase();
  if (u === "cashback") return `RD$ ${numStr}`;
  return `${numStr} ${etiquetaUnidadLealtad(val, u)}`;
}

function coincideNombreEntidadEnTexto(nombreEntidad, texto) {
  const target = normalizarTextoLealtad(nombreEntidad);
  const hay = normalizarTextoLealtad(texto);
  if (!target || !hay) return false;
  if (hay.includes(target)) return true;
  // Tokens significativos (> 3 caracteres, ignorando palabras genéricas)
  const stopWords = new Set(["banco", "supermercado", "supermercados", "tienda", "tiendas", "club", "del", "las", "los", "para"]);
  const tokens = target
    .split(/\s+/)
    .filter((tok) => tok.length >= 4 && !stopWords.has(tok));
  if (tokens.length === 0) return false;
  return tokens.every((tok) => {
    const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|\\b)${escaped}(\\b|$)`, "i").test(hay);
  });
}

const CATEGORIAS_EXCLUIDAS_COMERCIO = new Set([
  "Pago de préstamo",
  "Pago de tarjeta",
  "Pago de membresía",
  "Desembolso de préstamo",
  "Ahorro",
  "Corriente",
  "Inversión",
  "Corretaje",
]);

/**
 * Determina qué programas de lealtad activos generan puntos para un movimiento dado.
 * Permite acumulación simultánea (ej. compra en Bravo pagada con Mastercard Popular
 * genera tanto Millas Popular como Puntos Bravísimo).
 */
export function evaluarProgramasParaMovimiento(mov, programas = [], tasaUSD = 60) {
  if (!mov || !Array.isArray(programas) || programas.length === 0) return [];
  if (mov.type === "Ingreso" || mov.type === "Desembolso") return [];

  const amount = Number(mov.amount) || 0;
  if (amount <= 0) return [];

  const esPagoTarjeta = mov.category === "Pago de tarjeta";
  const tieneTarjeta = Boolean(
    mov.tarjetaId ||
      (mov.metodoPago === "Tarjeta de crédito" && (mov.tarjetaNombre || mov.tarjetaEntidadId))
  );
  const esConsumoTarjeta =
    mov.type !== "Ingreso" && mov.type !== "Desembolso" && !esPagoTarjeta && tieneTarjeta;
  const esGastoComercio =
    mov.type === "Gasto" && !CATEGORIAS_EXCLUIDAS_COMERCIO.has(mov.category);

  const resultados = [];

  for (const raw of programas) {
    const p = normalizarProgramaLealtad(raw);
    if (!p || !p.activo) continue;

    let coincide = false;

    if (p.tipoInstrumento === "tarjeta") {
      const mismaTarjetaId = Boolean(p.tarjetaId && mov.tarjetaId && p.tarjetaId === mov.tarjetaId);
      const mismoNombreTarjeta = Boolean(
        p.tarjetaNombre &&
          mov.tarjetaNombre &&
          normalizarTextoLealtad(p.tarjetaNombre) === normalizarTextoLealtad(mov.tarjetaNombre)
      );
      const mismaEntidadEmisora = Boolean(
        !p.tarjetaId &&
          p.entidadId &&
          (mov.tarjetaEntidadId === p.entidadId ||
            (!mov.tarjetaEntidadId && mov.entidadId === p.entidadId)) &&
          (esConsumoTarjeta || esPagoTarjeta)
      );
      const coincideEntidadEnTarjeta = Boolean(
        !p.tarjetaId &&
          p.entidadName &&
          (esConsumoTarjeta || esPagoTarjeta) &&
          coincideNombreEntidadEnTexto(
            p.entidadName,
            `${mov.tarjetaEntidadName || ""} ${mov.tarjetaNombre || ""}`
          )
      );
      const mismaTarjeta =
        mismaTarjetaId || mismoNombreTarjeta || mismaEntidadEmisora || coincideEntidadEnTarjeta;

      if (mismaTarjeta) {
        if (p.aplicarEn === "consumo" && esConsumoTarjeta) coincide = true;
        else if (p.aplicarEn === "pago" && esPagoTarjeta) coincide = true;
        else if (p.aplicarEn === "ambos" && (esConsumoTarjeta || esPagoTarjeta)) coincide = true;
      }
    } else if (p.tipoInstrumento === "membresia" || p.tipoInstrumento === "entidad") {
      if (esGastoComercio) {
        const mismaMembresia =
          p.membresiaId && mov.membresiaId && p.membresiaId === mov.membresiaId;
        const mismaEntidadId =
          p.entidadId && mov.entidadId && p.entidadId === mov.entidadId;
        const mismaEntidadNombre =
          p.entidadName &&
          mov.entidadName &&
          normalizarTextoLealtad(p.entidadName) === normalizarTextoLealtad(mov.entidadName);
        const mencionadoEnNota =
          !mov.entidadId &&
          p.entidadName &&
          coincideNombreEntidadEnTexto(p.entidadName, `${mov.description || ""} ${mov.category || ""}`);

        if (mismaMembresia || mismaEntidadId || mismaEntidadNombre || mencionadoEnNota) {
          coincide = true;
        }
      }
    }

    if (!coincide) continue;

    const puntosGanados = calcularPuntosLealtad(
      amount,
      mov.monedaTarjeta || "RDS",
      p,
      tasaUSD
    );

    if (puntosGanados > 0) {
      resultados.push({
        programa: p,
        puntosGanados,
        equivalenciaRD:
          p.valorPorUnidad > 0
            ? Math.round(puntosGanados * p.valorPorUnidad * 100) / 100
            : 0,
      });
    }
  }

  return resultados;
}

/**
 * Construye la lista unificada de programas de lealtad para Inicio y resúmenes,
 * enlazando datos vivos de tarjetas, membresías y entidades (e incluyendo tarjetas
 * de afiliado de comercios heredadas si no están duplicadas en programasLealtad).
 */
export function construirResumenLealtad({
  programasLealtad = [],
  entidades = [],
  tarjetas = [],
  membresias = [],
}) {
  const items = [];
  const entidadesConProgramaComercio = new Set();

  for (const raw of programasLealtad || []) {
    const p = normalizarProgramaLealtad(raw);
    if (!p) continue;
    const entidad =
      (entidades || []).find((e) => e.docId === p.entidadId) ||
      (entidades || []).find(
        (e) =>
          p.entidadName &&
          normalizarTextoLealtad(e.name) === normalizarTextoLealtad(p.entidadName)
      ) ||
      null;
    const tarjeta = p.tarjetaId
      ? (tarjetas || []).find((t) => t.id === p.tarjetaId) || null
      : null;
    const membresia = p.membresiaId
      ? (membresias || []).find((m) => m.id === p.membresiaId) || null
      : null;

    if (p.tipoInstrumento !== "tarjeta" && (entidad?.docId || p.entidadId)) {
      entidadesConProgramaComercio.add(entidad?.docId || p.entidadId);
    }

    const equivalenciaRD =
      p.valorPorUnidad > 0 ? Math.round(p.saldo * p.valorPorUnidad * 100) / 100 : 0;

    items.push({
      ...p,
      entidad,
      tarjeta,
      membresia,
      equivalenciaRD,
      esLegacyAfiliado: false,
    });
  }

  // Incluir también tarjetas de afiliado con puntos configurados en Entidades (ej. Bravo)
  // si aún no tienen un programa creado en programasLealtad.
  for (const e of entidades || []) {
    if (!e?.docId || entidadesConProgramaComercio.has(e.docId)) continue;
    const af = e.tarjetaAfiliado;
    if (!af) continue;
    const reglas = normalizarReglasPuntos(af.reglasPuntos);
    const estado = normalizarEstadoPuntos(af.puntos);
    if (!reglas.habilitado && estado.saldo <= 0) continue;
    const valorPorUnidad = reglas.valorPorPunto || 1;
    items.push({
      id: `legacy_${e.docId}`,
      nombre: reglas.nombrePrograma || af.nombre || `Puntos ${e.name}`,
      unidad: "puntos",
      entidadId: e.docId,
      entidadName: e.name || "",
      entidadLogoUrl: e.logoUrl || "",
      tipoInstrumento: "membresia",
      tarjetaId: null,
      tarjetaNombre: "",
      membresiaId: null,
      membresiaNombre: af.nombre || "",
      esGratis: true,
      activo: reglas.habilitado,
      monedaRegla: "DOP",
      montoPorUnidad: reglas.montoPorPunto || 100,
      unidadesPorMonto: reglas.puntosPorMonto || 1,
      valorPorUnidad,
      aplicarEn: "consumo",
      redondeo: "floor",
      saldo: estado.saldo,
      historial: estado.historial,
      notas: "",
      entidad: e,
      tarjeta: null,
      membresia: null,
      equivalenciaRD: Math.round(estado.saldo * valorPorUnidad * 100) / 100,
      esLegacyAfiliado: true,
    });
  }

  return items;
}
