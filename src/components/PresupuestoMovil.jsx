import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ShoppingCart,
  UtensilsCrossed,
  Car,
  Fuel,
  Ticket,
  Wifi,
  HeartPulse,
  Home,
  User,
  Landmark,
  FileText,
  PiggyBank,
  CreditCard,
  Briefcase,
  Gift,
  GraduationCap,
  Shirt,
  Sparkles,
  Tag,
  X,
  Check,
  Lock,
  CalendarDays,
  CheckSquare,
  Shield,
} from "lucide-react";
import { quincenaDeFecha } from "../lib/presupuestoConsumo";
import { periodoActualConfigurado } from "../lib/quincenaConfig";
import EntidadLogoBadge from "./EntidadLogoBadge.jsx";

const MESES_LARGOS = [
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

// Paleta plana mate para círculos de categoría (sin brillos neón)
const PALETA_CATEGORIA = [
  "#0f9d94", // teal
  "#e25845", // coral
  "#2f76d2", // blue
  "#d99b18", // amber
  "#7b4bc4", // purple
  "#2e8b57", // emerald
  "#c94f7c", // rose
  "#4c6b8a", // slate blue
  "#b86b35", // terracotta
  "#2a8086", // petrol
];

function hashNombre(str) {
  let h = 0;
  const s = String(str || "").toLowerCase();
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function formatMoney(n) {
  const num = Number(n) || 0;
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString("es", {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${num < 0 ? "-" : ""}$${formatted}`;
}

function formatDateShort(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return "";
  const parts = dateStr.split("-");
  if (parts.length < 3) return dateStr;
  return `${parts[2]}/${parts[1]}`;
}

function resolverVisualCategoria(nombre, categoriaSuperior = "", customColor = null) {
  const txt = `${nombre || ""} ${categoriaSuperior || ""}`.toLowerCase();
  let Icono = Tag;
  let colorDefault = PALETA_CATEGORIA[hashNombre(nombre) % PALETA_CATEGORIA.length];

  if (/supermercado|compra|despensa|grocer|mercado/.test(txt)) {
    Icono = ShoppingCart;
    colorDefault = "#0f9d94";
  } else if (/almuerzo|comida|restauran|cena|desayuno|café|cafe|alimentaci|dining|food/.test(txt)) {
    Icono = UtensilsCrossed;
    colorDefault = "#e25845";
  } else if (/combustible|gasolina|peaje/.test(txt)) {
    Icono = Fuel;
    colorDefault = "#2f76d2";
  } else if (/veh[ií]culo|transporte|carro|auto|uber|taxi|mantenimiento|parqueo/.test(txt)) {
    Icono = Car;
    colorDefault = "#2f76d2";
  } else if (/entretenimiento|ocio|cine|salida|divers|vacacion|viaje/.test(txt)) {
    Icono = Ticket;
    colorDefault = "#d99b18";
  } else if (/suscrip|internet|wifi|tel[eé]fono|celular|cable|conectividad|streaming|servicio/.test(txt)) {
    Icono = Wifi;
    colorDefault = "#7b4bc4";
  } else if (/salud|farmacia|m[eé]dic|cl[ií]nica|bienestar|seguro|gimnasio/.test(txt)) {
    Icono = HeartPulse;
    colorDefault = "#2e8b57";
  } else if (/hogar|vivienda|alquiler|renta|casa|luz|agua|electric|coraasan|edenorte/.test(txt)) {
    Icono = Home;
    colorDefault = "#3f729b";
  } else if (/pr[eé]stamo|deuda|cuota|banco|compromiso|hipoteca/.test(txt)) {
    Icono = Landmark;
    colorDefault = "#5a57b8";
  } else if (/contrato/.test(txt)) {
    Icono = FileText;
    colorDefault = "#2a8086";
  } else if (/tarjeta/.test(txt)) {
    Icono = CreditCard;
    colorDefault = "#8b4ca8";
  } else if (/ahorro|meta|inversi|fondo/.test(txt)) {
    Icono = PiggyBank;
    colorDefault = "#248f60";
  } else if (/ropa|calzado|moda|vestimenta/.test(txt)) {
    Icono = Shirt;
    colorDefault = "#c94f7c";
  } else if (/educaci|curso|universidad|colegio|libro/.test(txt)) {
    Icono = GraduationCap;
    colorDefault = "#396cb0";
  } else if (/regalo|detalle|diezmo|donaci|ofrenda|iglesia/.test(txt)) {
    Icono = Gift;
    colorDefault = "#c96a2b";
  } else if (/personal|familia|barber|sal[oó]n|peluquer/.test(txt)) {
    Icono = User;
    colorDefault = "#b8557a";
  } else if (/trabajo|negocio|oficina/.test(txt)) {
    Icono = Briefcase;
    colorDefault = "#4c6b8a";
  } else if (/extra|imprevisto|varios|otros/.test(txt)) {
    Icono = Sparkles;
    colorDefault = "#6d648a";
  }

  return {
    Icono,
    color: customColor && /^#[0-9a-f]{3,8}$/i.test(customColor) ? customColor : colorDefault,
  };
}

export default function PresupuestoMovil({
  year,
  initialMonth,
  initialQuincena,
  categorias = [],
  movimientos = [],
  diasCobro = [15, 30],
  getCelda,
  getCeldaEventoCategoria,
  getCeldaPrestamosTodos,
  getCeldaContratosTodos,
  getCeldaTarjetasMinimoTodos,
  getCeldaMetasTodos,
  getCeldaDiezmoMes,
  getCeldaAhorroMes,
  getCeldaOrdenesSupermercado,
  getEntidadOrdenesSupermercado,
  getCeldaSegurosTodos,
  getIngresoMes,
  getIngresoReportado,
  getDesgloseEntidades,
  onSaveCelda,
  onChangeYear,
  onOpenChecklist,
  onOpenOrden,
  esVistaCompartida = false,
  savingKey = null,
}) {
  const periodoHoy = useMemo(() => periodoActualConfigurado(diasCobro), [diasCobro]);
  const quincenaInicial =
    initialQuincena === "Q1" || initialQuincena === "Q2"
      ? initialQuincena
      : periodoHoy.quincena === "Q2"
        ? "Q2"
        : "Q1";

  const [mesSel, setMesSel] = useState(() =>
    Math.min(12, Math.max(1, initialMonth || periodoHoy.month || new Date().getMonth() + 1))
  );
  const [alcance, setAlcance] = useState(quincenaInicial); // "MES" | "Q1" | "Q2"
  const [selectorMesAbierto, setSelectorMesAbierto] = useState(false);
  const [mostrarSinPresupuesto, setMostrarSinPresupuesto] = useState(false);
  const [itemDetalle, setItemDetalle] = useState(null);
  const [editQ1, setEditQ1] = useState("");
  const [editQ2, setEditQ2] = useState("");
  const [guardadoOk, setGuardadoOk] = useState(false);
  const usuarioEditoPeriodoRef = useRef(false);

  // Si la configuración de días de cobro llega desde Firestore después del primer render
  // y el usuario todavía no cambió el periodo manualmente, alinea mes y quincena con el Checklist.
  useEffect(() => {
    if (usuarioEditoPeriodoRef.current) return;
    setMesSel(Math.min(12, Math.max(1, initialMonth || periodoHoy.month)));
    setAlcance(quincenaInicial);
    if (onChangeYear && periodoHoy.year && periodoHoy.year !== year) {
      onChangeYear(periodoHoy.year);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodoHoy.year, periodoHoy.month, periodoHoy.quincena, initialMonth, quincenaInicial]);

  // Sincroniza si el año cambia desde fuera
  useEffect(() => {
    setItemDetalle(null);
  }, [year]);

  const navegarMes = (delta) => {
    usuarioEditoPeriodoRef.current = true;
    setSelectorMesAbierto(false);
    const next = mesSel + delta;
    if (next < 1) {
      if (onChangeYear) {
        onChangeYear(year - 1);
        setMesSel(12);
      }
    } else if (next > 12) {
      if (onChangeYear) {
        onChangeYear(year + 1);
        setMesSel(1);
      }
    } else {
      setMesSel(next);
    }
  };

  // Calcula gastos reales por categoría en el periodo seleccionado (MES, Q1 o Q2)
  const { gastosPorCat, movimientosPorCat } = useMemo(() => {
    const sumMap = new Map();
    const listMap = new Map();

    for (const m of movimientos || []) {
      const esEgreso =
        m.type === "Gasto" ||
        m.type === "Pago de préstamo" ||
        m.type === "Pago de tarjeta" ||
        m.type === "Pago de membresía" ||
        m.type === "Pago de servicio";
      if (!esEgreso) continue;
      const qInfo = quincenaDeFecha(m.date, diasCobro);
      if (!qInfo || qInfo.year !== year || qInfo.month !== mesSel) continue;
      if (alcance !== "MES" && qInfo.quincena !== alcance) continue;

      const catKey = String(m.category || (m.type !== "Gasto" ? m.type : "Otros")).trim() || "Otros";
      const amt = Number(m.amount) || 0;
      sumMap.set(catKey, (sumMap.get(catKey) || 0) + amt);
      if (!listMap.has(catKey)) listMap.set(catKey, []);
      listMap.get(catKey).push(m);
    }

    for (const arr of listMap.values()) {
      arr.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    }

    return { gastosPorCat: sumMap, movimientosPorCat: listMap };
  }, [movimientos, diasCobro, year, mesSel, alcance]);

  // Construye filas unificadas de categorías + compromisos fijos con presupuesto
  const { itemsActivos, itemsInactivos, totalGastado, totalLimite, ingresoEsperado } = useMemo(() => {
    const quincenas = alcance === "MES" ? ["Q1", "Q2"] : [alcance];
    const activos = [];
    const inactivos = [];
    const categoriasYaIncluidas = new Set();

    for (const cat of categorias) {
      categoriasYaIncluidas.add(cat.nombre);
      const q1Base = getCelda ? getCelda(cat.nombre, mesSel, "Q1") || 0 : 0;
      const q2Base = getCelda ? getCelda(cat.nombre, mesSel, "Q2") || 0 : 0;
      const q1Evt = getCeldaEventoCategoria ? getCeldaEventoCategoria(cat.nombre, mesSel, "Q1") || 0 : 0;
      const q2Evt = getCeldaEventoCategoria ? getCeldaEventoCategoria(cat.nombre, mesSel, "Q2") || 0 : 0;

      const limite = quincenas.reduce((s, q) => {
        const base = q === "Q1" ? q1Base : q2Base;
        const evt = q === "Q1" ? q1Evt : q2Evt;
        // Si el usuario ya asignó un monto manual (> 0) en esta quincena,
        // ese valor define el presupuesto y no se suma otra vez el evento del calendario.
        return s + (base > 0 ? base : evt);
      }, 0);

      const gastado = gastosPorCat.get(cat.nombre) || 0;
      const movs = movimientosPorCat.get(cat.nombre) || [];
      const visual = resolverVisualCategoria(cat.nombre, cat.categoriaSuperior, cat.color);
      const pct = limite > 0 ? (gastado / limite) * 100 : gastado > 0 ? 100 : 0;

      const row = {
        id: `cat:${cat.nombre}`,
        tipo: "categoria",
        nombre: cat.nombre,
        categoriaSuperior: cat.categoriaSuperior || "",
        gastado,
        limite,
        q1Base,
        q2Base,
        q1Evt,
        q2Evt,
        pct,
        editable: !cat.soloAsignablePorPuntos && !esVistaCompartida,
        soloPuntos: Boolean(cat.soloAsignablePorPuntos),
        movimientos: movs,
        ...visual,
      };

      if (limite > 0 || gastado > 0) {
        activos.push(row);
      } else {
        inactivos.push(row);
      }
    }

    // Agrega compromisos automáticos si tienen monto presupuestado en el periodo
    const compromRows = [
      {
        id: "sys:prestamos",
        nombre: "Préstamos y cuotas",
        catMatch: /pr[eé]stamo|cuota/i,
        limite: quincenas.reduce((s, q) => s + (getCeldaPrestamosTodos ? getCeldaPrestamosTodos(mesSel, q) : 0), 0),
        Icono: Landmark,
        color: "#5a57b8",
      },
      {
        id: "sys:contratos",
        nombre: "Contratos y servicios",
        catMatch: /contrato|pago de servicio/i,
        limite: quincenas.reduce((s, q) => s + (getCeldaContratosTodos ? getCeldaContratosTodos(mesSel, q) : 0), 0),
        Icono: FileText,
        color: "#2a8086",
      },
      {
        id: "sys:tarjetas",
        nombre: "Pago de tarjeta",
        catMatch: /tarjeta/i,
        limite: quincenas.reduce((s, q) => s + (getCeldaTarjetasMinimoTodos ? getCeldaTarjetasMinimoTodos(mesSel, q) : 0), 0),
        Icono: CreditCard,
        color: "#8b4ca8",
      },
      {
        id: "sys:ahorro",
        nombre: "Ahorro y metas",
        catMatch: /ahorro|meta/i,
        limite:
          quincenas.reduce((s, q) => s + (getCeldaMetasTodos ? getCeldaMetasTodos(mesSel, q) : 0), 0) +
          (getCeldaAhorroMes ? getCeldaAhorroMes(mesSel, alcance) : 0),
        Icono: PiggyBank,
        color: "#248f60",
      },
      {
        id: "sys:supermercado",
        nombre: "Compra de Supermercado",
        catMatch: /compra de supermercado|supermercado|despensa/i,
        limite: quincenas.reduce(
          (s, q) => s + (getCeldaOrdenesSupermercado ? getCeldaOrdenesSupermercado(mesSel, q) : 0),
          0
        ),
        Icono: ShoppingCart,
        color: "#0f9d94",
        entidadBadge: getEntidadOrdenesSupermercado ? getEntidadOrdenesSupermercado(mesSel, alcance) : null,
      },
      {
        id: "sys:seguros",
        nombre: "Seguros en cuotas",
        catMatch: /seguro|p[oó]liza/i,
        limite: quincenas.reduce((s, q) => s + (getCeldaSegurosTodos ? getCeldaSegurosTodos(mesSel, q) : 0), 0),
        Icono: Shield,
        color: "#2e8b57",
      },
      {
        id: "sys:diezmo",
        nombre: "Diezmo",
        catMatch: /diezmo/i,
        limite: getCeldaDiezmoMes ? getCeldaDiezmoMes(mesSel, alcance) : 0,
        Icono: Gift,
        color: "#c96a2b",
      },
    ];

    for (const c of compromRows) {
      if (c.limite <= 0 && !(c.id === "sys:supermercado" && c.entidadBadge)) continue;
      // Busca gastos asociados no contabilizados ya en categorías personalizadas
      let gastadoExtra = 0;
      const movsExtra = [];
      for (const [catName, amt] of gastosPorCat.entries()) {
        if (categoriasYaIncluidas.has(catName)) continue;
        if (c.catMatch.test(catName)) {
          gastadoExtra += amt;
          categoriasYaIncluidas.add(catName);
          movsExtra.push(...(movimientosPorCat.get(catName) || []));
        }
      }
      activos.push({
        id: c.id,
        tipo: "compromiso",
        nombre: c.nombre,
        categoriaSuperior: "Compromiso automático",
        gastado: gastadoExtra,
        limite: c.limite,
        q1Base: 0,
        q2Base: 0,
        pct: c.limite > 0 ? (gastadoExtra / c.limite) * 100 : 0,
        editable: false,
        soloPuntos: false,
        movimientos: movsExtra,
        Icono: c.Icono,
        color: c.color,
        entidadBadge: c.entidadBadge || null,
      });
    }

    // Incluye gastos registrados en categorías que no existen en el catálogo de categorías
    for (const [catName, amt] of gastosPorCat.entries()) {
      if (categoriasYaIncluidas.has(catName) || amt <= 0) continue;
      const visual = resolverVisualCategoria(catName);
      activos.push({
        id: `extra:${catName}`,
        tipo: "extra",
        nombre: catName,
        categoriaSuperior: "Sin límite asignado",
        gastado: amt,
        limite: 0,
        q1Base: 0,
        q2Base: 0,
        pct: 100,
        editable: false,
        soloPuntos: false,
        movimientos: movimientosPorCat.get(catName) || [],
        ...visual,
      });
    }

    // Ordenar: Pago de tarjeta en la primera parte cuando tiene monto presupuestado; luego por gasto y límite
    activos.sort((a, b) => {
      const aTar = a.id === "sys:tarjetas" && a.limite > 0 ? 1 : 0;
      const bTar = b.id === "sys:tarjetas" && b.limite > 0 ? 1 : 0;
      if (aTar !== bTar) return bTar - aTar;
      if (b.gastado !== a.gastado) return b.gastado - a.gastado;
      return b.limite - a.limite;
    });

    // La fila "Pago de tarjeta" es un compromiso, no un gasto nuevo: se ve en la
    // lista pero no suma al total (sus consumos ya cuentan en su categoría).
    const sumables = activos.filter((r) => r.id !== "sys:tarjetas");
    const sumG = sumables.reduce((s, r) => s + r.gastado, 0);
    const sumL = sumables.reduce((s, r) => s + r.limite, 0);
    const ing = getIngresoMes ? getIngresoMes(mesSel, alcance) : 0;

    return {
      itemsActivos: activos,
      itemsInactivos: inactivos,
      totalGastado: sumG,
      totalLimite: sumL,
      ingresoEsperado: ing,
    };
  }, [
    categorias,
    mesSel,
    alcance,
    gastosPorCat,
    movimientosPorCat,
    getCelda,
    getCeldaEventoCategoria,
    getCeldaPrestamosTodos,
    getCeldaContratosTodos,
    getCeldaTarjetasMinimoTodos,
    getCeldaMetasTodos,
    getCeldaDiezmoMes,
    getCeldaAhorroMes,
    getCeldaOrdenesSupermercado,
    getEntidadOrdenesSupermercado,
    getCeldaSegurosTodos,
    getIngresoMes,
    esVistaCompartida,
  ]);

  const ingresoReportadoInfo = useMemo(() => {
    if (!getIngresoReportado) return { reportado: false, parcial: false };
    return getIngresoReportado(mesSel, alcance) || { reportado: false, parcial: false };
  }, [getIngresoReportado, mesSel, alcance]);

  const restante = totalLimite - totalGastado;
  const pctGlobal = totalLimite > 0 ? Math.round((totalGastado / totalLimite) * 100) : 0;
  const pctRing = totalLimite > 0 ? Math.min(100, Math.max(0, (totalGastado / totalLimite) * 100)) : 0;
  const excedidoGlobal = totalLimite > 0 && totalGastado > totalLimite;
  const ringColor = excedidoGlobal ? "var(--stamp)" : pctGlobal >= 85 ? "var(--amber)" : "var(--sage)";

  // Geometría SVG del anillo circular
  const ringSize = 86;
  const strokeW = 8;
  const radius = (ringSize - strokeW) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pctRing / 100) * circumference;

  const abrirDetalle = (item) => {
    setItemDetalle(item);
    setEditQ1(item.q1Base > 0 ? String(item.q1Base) : "");
    setEditQ2(item.q2Base > 0 ? String(item.q2Base) : "");
    setGuardadoOk(false);
  };

  // Mantener sincronizado el detalle si cambian los datos en Firestore
  const itemDetalleVivo = useMemo(() => {
    if (!itemDetalle) return null;
    return (
      itemsActivos.find((i) => i.id === itemDetalle.id) ||
      itemsInactivos.find((i) => i.id === itemDetalle.id) ||
      itemDetalle
    );
  }, [itemDetalle, itemsActivos, itemsInactivos]);

  const desgloseEntidadesDetalle = useMemo(() => {
    if (!itemDetalleVivo || !getDesgloseEntidades) return { tituloSeccion: "", items: [] };
    return getDesgloseEntidades(itemDetalleVivo.id, mesSel, alcance) || { tituloSeccion: "", items: [] };
  }, [itemDetalleVivo, getDesgloseEntidades, mesSel, alcance]);

  const guardarPresupuestoDetalle = async () => {
    if (!itemDetalleVivo || !itemDetalleVivo.editable || !onSaveCelda) return;
    await onSaveCelda(itemDetalleVivo.nombre, mesSel, "Q1", editQ1);
    await onSaveCelda(itemDetalleVivo.nombre, mesSel, "Q2", editQ2);
    setGuardadoOk(true);
    setTimeout(() => setGuardadoOk(false), 1800);
  };

  const etiquetaMesActual = `${MESES_LARGOS[mesSel - 1]} ${year}`;
  const esMesActualReal = year === periodoHoy.year && mesSel === periodoHoy.month;

  return (
    <div className="despensa-presupuesto-movil">
      {/* Cabecera superior limpia: flecha izquierda + selector de mes centrado + flecha derecha */}
      <div className="despensa-pm-header">
        <button
          type="button"
          onClick={() => navegarMes(-1)}
          title="Mes anterior"
          aria-label="Mes anterior"
          className="despensa-pm-arrow-btn"
        >
          <ChevronLeft size={22} strokeWidth={2.75} />
        </button>

        <div className="despensa-pm-month-center">
          <button
            type="button"
            onClick={() => setSelectorMesAbierto((v) => !v)}
            className="despensa-pm-month-trigger"
            aria-expanded={selectorMesAbierto}
          >
            <span>{esMesActualReal ? `Este mes · ${MESES_LARGOS[mesSel - 1]}` : etiquetaMesActual}</span>
            <ChevronDown size={16} style={{ color: "var(--ink-soft)" }} />
          </button>

          {selectorMesAbierto && (
            <div className="despensa-pm-month-popover" role="listbox" aria-label="Elegir mes">
              <div className="despensa-pm-month-year-row">
                <button
                  type="button"
                  onClick={() => {
                    usuarioEditoPeriodoRef.current = true;
                    if (onChangeYear) onChangeYear(year - 1);
                  }}
                  className="despensa-pm-arrow-btn"
                  aria-label="Año anterior"
                >
                  <ChevronLeft size={16} strokeWidth={2.75} />
                </button>
                <span className="despensa-tab-font" style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>
                  {year}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    usuarioEditoPeriodoRef.current = true;
                    if (onChangeYear) onChangeYear(year + 1);
                  }}
                  className="despensa-pm-arrow-btn"
                  aria-label="Año siguiente"
                >
                  <ChevronRight size={16} strokeWidth={2.75} />
                </button>
              </div>
              <div className="despensa-pm-month-grid">
                {MESES_LARGOS.map((nombreMes, idx) => {
                  const mNum = idx + 1;
                  const activo = mNum === mesSel;
                  return (
                    <button
                      key={nombreMes}
                      type="button"
                      onClick={() => {
                        usuarioEditoPeriodoRef.current = true;
                        setMesSel(mNum);
                        setSelectorMesAbierto(false);
                      }}
                      className={`despensa-pm-month-cell${activo ? " is-active" : ""}`}
                    >
                      {nombreMes.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => navegarMes(1)}
          title="Mes siguiente"
          aria-label="Mes siguiente"
          className="despensa-pm-arrow-btn"
        >
          <ChevronRight size={22} strokeWidth={2.75} />
        </button>
      </div>

      {/* Control segmentado compacto: Mes completo | Q1 | Q2 */}
      <div className="despensa-pm-segmented" role="tablist" aria-label="Periodo del presupuesto">
        {[
          { id: "MES", label: "Mes completo" },
          { id: "Q1", label: "1ra quincena" },
          { id: "Q2", label: "2da quincena" },
        ].map((opt) => (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={alcance === opt.id}
            onClick={() => {
              usuarioEditoPeriodoRef.current = true;
              setAlcance(opt.id);
            }}
            className={`despensa-pm-seg-btn${alcance === opt.id ? " is-active" : ""}`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Tarjeta principal Hero (Anillo % a la izquierda | Gastado y Restante/Excedido a la derecha sin interferencia) */}
      <div className="despensa-pm-hero-card">
        <div className="despensa-pm-hero-grid">
          <div className="despensa-pm-ring-wrap" aria-label={`${pctGlobal}% del límite usado`}>
            <svg width={ringSize} height={ringSize} viewBox={`0 0 ${ringSize} ${ringSize}`}>
              <circle
                cx={ringSize / 2}
                cy={ringSize / 2}
                r={radius}
                fill="none"
                stroke="var(--line-soft)"
                strokeWidth={strokeW}
              />
              <circle
                cx={ringSize / 2}
                cy={ringSize / 2}
                r={radius}
                fill="none"
                stroke={ringColor}
                strokeWidth={strokeW}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`}
                style={{ transition: "stroke-dashoffset 0.35s cubic-bezier(0.16, 1, 0.3, 1)" }}
              />
            </svg>
            <div className="despensa-pm-ring-center">
              <span
                className={`despensa-mono despensa-pm-ring-pct${pctGlobal >= 1000 ? " is-compact" : ""}`}
              >
                {pctGlobal}%
              </span>
              <span className="despensa-pm-ring-sub">del límite</span>
            </div>
          </div>

          <div className="despensa-pm-hero-metrics">
            <div className="despensa-pm-hero-col">
              <span className="despensa-pm-hero-label">Gastado</span>
              <span className="despensa-mono despensa-pm-hero-value">
                {formatMoney(totalGastado)}
              </span>
              <span className="despensa-pm-hero-sub">
                de {formatMoney(totalLimite)} límite
              </span>
            </div>

            <div className="despensa-pm-hero-col despensa-pm-hero-col--divider">
              <span className="despensa-pm-hero-label">{excedidoGlobal ? "Excedido" : "Restante"}</span>
              <div className="despensa-pm-hero-value-row">
                <span
                  className="despensa-mono despensa-pm-hero-value"
                  style={{ color: excedidoGlobal ? "var(--stamp)" : "var(--sage)" }}
                >
                  {formatMoney(Math.abs(restante))}
                </span>
                <span className="despensa-pm-hero-sub">
                  {excedidoGlobal ? "sobre límite" : "disponible"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {(ingresoEsperado > 0 || onOpenChecklist) && (
          <div className="despensa-pm-hero-footer">
            {ingresoEsperado > 0 ? (
              <span
                title={
                  ingresoReportadoInfo.reportado
                    ? "Ingreso neto reportado y bloqueado (definitivo · no editable)"
                    : undefined
                }
                style={{
                  fontSize: 12,
                  color: ingresoReportadoInfo.reportado ? "var(--sage)" : "var(--ink-soft)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                {ingresoReportadoInfo.reportado && <Lock size={11.5} style={{ flexShrink: 0 }} />}
                <span>
                  {ingresoReportadoInfo.reportado
                    ? ingresoReportadoInfo.parcial
                      ? "Ingreso (1 quincena reportada):"
                      : "Ingreso reportado:"
                    : "Ingreso esperado:"}{" "}
                  <strong
                    className="despensa-mono"
                    style={{ color: ingresoReportadoInfo.reportado ? "var(--sage)" : "var(--ink)" }}
                  >
                    {formatMoney(ingresoEsperado)}
                  </strong>
                </span>
              </span>
            ) : (
              <span />
            )}
            {onOpenChecklist && (
              <button
                type="button"
                onClick={() =>
                  onOpenChecklist({
                    year,
                    month: mesSel,
                    quincena: alcance === "Q2" ? "Q2" : initialQuincena || "Q1",
                  })
                }
                className="despensa-pm-checklist-link"
              >
                <CheckSquare size={13} />
                <span>Checklist</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Encabezado de sección de Categorías (Categorías | Gastado / Límite) */}
      <div className="despensa-pm-section-head">
        <span className="despensa-pm-section-title">Categorías</span>
        <span className="despensa-pm-section-meta">Gastado / Límite</span>
      </div>

      {/* Listado plano mate de Categorías */}
      <div className="despensa-pm-cat-card">
        {itemsActivos.length === 0 ? (
          <div style={{ padding: "26px 16px", textAlign: "center", fontSize: 13, color: "var(--ink-soft)" }}>
            Sin montos presupuestados ni gastos en {etiquetaMesActual}. Toca una categoría abajo para asignar su límite.
          </div>
        ) : (
          itemsActivos.map((item, idx) => {
            const Icono = item.Icono;
            const excedido = item.limite > 0 && item.gastado > item.limite;
            const sinLimite = item.limite <= 0 && item.gastado > 0;
            const barColor = excedido || sinLimite ? "var(--stamp)" : item.color;
            const barPct = item.limite > 0 ? Math.min(100, Math.max(0, (item.gastado / item.limite) * 100)) : item.gastado > 0 ? 100 : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => abrirDetalle(item)}
                className={`despensa-pm-cat-row${idx > 0 ? " has-divider" : ""}`}
              >
                {item.entidadBadge ? (
                  <EntidadLogoBadge
                    entidad={item.entidadBadge}
                    size={38}
                    borderColor="var(--line)"
                  />
                ) : (
                  <span
                    className="despensa-pm-cat-circle"
                    style={{ background: item.color }}
                    aria-hidden="true"
                  >
                    <Icono size={19} strokeWidth={2.1} color="#ffffff" />
                  </span>
                )}

                <div className="despensa-pm-cat-body">
                  <div className="despensa-pm-cat-top">
                    <span className="despensa-pm-cat-name">{item.nombre}</span>
                    <span className="despensa-mono despensa-pm-cat-amounts">
                      <span style={{ color: excedido || sinLimite ? "var(--stamp)" : item.color, fontWeight: 700 }}>
                        {formatMoney(item.gastado)}
                      </span>
                      <span style={{ color: "var(--ink-soft)", fontWeight: 500 }}>
                        {" / "}
                        {item.limite > 0 ? formatMoney(item.limite) : "Sin límite"}
                      </span>
                    </span>
                  </div>

                  <div className="despensa-pm-progress-track">
                    <div
                      className="despensa-pm-progress-fill"
                      style={{
                        width: `${barPct}%`,
                        background: barColor,
                      }}
                    />
                  </div>
                </div>

                <ChevronRight size={16} style={{ color: "var(--ink-soft)", flexShrink: 0 }} />
              </button>
            );
          })
        )}
      </div>

      {/* Categorías sin presupuesto en este mes (desplegable para asignar rápido) */}
      {itemsInactivos.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <button
            type="button"
            onClick={() => setMostrarSinPresupuesto((v) => !v)}
            className="despensa-pm-inactive-toggle"
          >
            <span>Sin límite en {MESES_LARGOS[mesSel - 1]} ({itemsInactivos.length})</span>
            {mostrarSinPresupuesto ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {mostrarSinPresupuesto && (
            <div className="despensa-pm-cat-card" style={{ marginTop: 8 }}>
              {itemsInactivos.map((item, idx) => {
                const Icono = item.Icono;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => abrirDetalle(item)}
                    className={`despensa-pm-cat-row${idx > 0 ? " has-divider" : ""}`}
                    style={{ minHeight: 54, paddingTop: 10, paddingBottom: 10 }}
                  >
                    <span
                      className="despensa-pm-cat-circle"
                      style={{ width: 34, height: 34, background: item.color, opacity: 0.85 }}
                      aria-hidden="true"
                    >
                      <Icono size={16} strokeWidth={2.1} color="#ffffff" />
                    </span>
                    <div className="despensa-pm-cat-body">
                      <div className="despensa-pm-cat-top" style={{ marginBottom: 0 }}>
                        <span className="despensa-pm-cat-name" style={{ fontWeight: 500 }}>{item.nombre}</span>
                        <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                          {item.editable ? "Asignar" : "$0"}
                        </span>
                      </div>
                    </div>
                    <ChevronRight size={15} style={{ color: "var(--ink-soft)", flexShrink: 0 }} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Hoja inferior (Bottom Sheet) de detalle y edición rápida de categoría */}
      {itemDetalleVivo &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="despensa-pm-sheet-backdrop"
            onClick={() => setItemDetalle(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`Detalle de ${itemDetalleVivo.nombre}`}
          >
            <div className="despensa-pm-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="despensa-pm-sheet-handle" />

              <div className="despensa-pm-sheet-header">
                <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                  {itemDetalleVivo.entidadBadge ? (
                    <EntidadLogoBadge
                      entidad={itemDetalleVivo.entidadBadge}
                      size={38}
                      borderColor="var(--line)"
                    />
                  ) : (
                    <span
                      className="despensa-pm-cat-circle"
                      style={{ background: itemDetalleVivo.color }}
                    >
                      <itemDetalleVivo.Icono size={19} strokeWidth={2.1} color="#ffffff" />
                    </span>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 16,
                        fontWeight: 700,
                        color: "var(--ink)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {itemDetalleVivo.nombre}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                      {etiquetaMesActual} · {alcance === "MES" ? "Mes completo" : alcance === "Q1" ? "1ra quincena" : "2da quincena"}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setItemDetalle(null)}
                  aria-label="Cerrar detalle"
                  className="despensa-pm-sheet-close"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Resumen compacto del rubro */}
              <div className="despensa-pm-sheet-stats">
                <div>
                  <div className="despensa-pm-hero-label">Gastado</div>
                  <div className="despensa-mono" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)" }}>
                    {formatMoney(itemDetalleVivo.gastado)}
                  </div>
                </div>
                <div>
                  <div className="despensa-pm-hero-label">Límite</div>
                  <div className="despensa-mono" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)" }}>
                    {formatMoney(itemDetalleVivo.limite)}
                  </div>
                </div>
                <div>
                  <div className="despensa-pm-hero-label">
                    {itemDetalleVivo.gastado > itemDetalleVivo.limite && itemDetalleVivo.limite > 0 ? "Excedido" : "Restante"}
                  </div>
                  <div
                    className="despensa-mono"
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      color:
                        itemDetalleVivo.limite > 0 && itemDetalleVivo.gastado > itemDetalleVivo.limite
                          ? "var(--stamp)"
                          : "var(--sage)",
                    }}
                  >
                    {formatMoney(Math.abs(itemDetalleVivo.limite - itemDetalleVivo.gastado))}
                  </div>
                </div>
              </div>

              {/* Desglose por entidad: muestra a qué entidad/banco va cada cuota del total */}
              {desgloseEntidadesDetalle.items.length > 0 && (() => {
                const totalDesglose = desgloseEntidadesDetalle.items.reduce((s, it) => s + (Number(it.monto) || 0), 0);
                return (
                  <div className="despensa-pm-desglose">
                    <div className="despensa-pm-desglose-head">
                      <span>{desgloseEntidadesDetalle.tituloSeccion || "Detalle por entidad"}</span>
                      <span className="despensa-pm-desglose-count">
                        {desgloseEntidadesDetalle.items.length}{" "}
                        {desgloseEntidadesDetalle.items.length === 1 ? "entidad" : "entidades"}
                      </span>
                    </div>

                    <div className="despensa-pm-desglose-list">
                      {desgloseEntidadesDetalle.items.map((ent, idx) => {
                        const pctParte = totalDesglose > 0 ? Math.round((ent.monto / totalDesglose) * 100) : 0;
                        const estaPagado = ent.pagado > 0 && ent.pagado >= ent.monto - 0.01;
                        const pagoParcial = ent.pagado > 0 && !estaPagado;

                        return (
                          <div
                            key={ent.id || idx}
                            className={`despensa-pm-desglose-row${idx > 0 ? " has-divider" : ""}`}
                            onClick={
                              ent.ordenId && onOpenOrden
                                ? () => {
                                    setItemDetalle(null);
                                    onOpenOrden(ent.ordenId);
                                  }
                                : undefined
                            }
                            style={ent.ordenId && onOpenOrden ? { cursor: "pointer" } : undefined}
                          >
                            <EntidadLogoBadge
                              entidad={ent.entidad}
                              size={34}
                              borderColor="var(--line)"
                            />
                            <div className="despensa-pm-desglose-main">
                              <div className="despensa-pm-desglose-title">{ent.titulo}</div>
                              <div className="despensa-pm-desglose-sub">
                                <span>{ent.subtitulo}</span>
                                {estaPagado && (
                                  <span style={{ color: "var(--sage)", fontWeight: 600 }}> · Pagado</span>
                                )}
                                {pagoParcial && (
                                  <span style={{ color: "var(--amber)", fontWeight: 600 }}>
                                    {" "}· Abonado {formatMoney(ent.pagado)}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="despensa-pm-desglose-right">
                              <span className="despensa-mono despensa-pm-desglose-amt">
                                {formatMoney(ent.monto)}
                              </span>
                              {ent.ordenId && onOpenOrden && !ent.completada ? (
                                <span style={{ fontSize: 10.5, fontWeight: 700, color: "#0f9d94" }}>
                                  Abrir lista →
                                </span>
                              ) : desgloseEntidadesDetalle.items.length > 1 ? (
                                <span className="despensa-mono despensa-pm-desglose-pct">
                                  {pctParte}%
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {desgloseEntidadesDetalle.items.length > 1 && (
                      <div className="despensa-pm-desglose-total">
                        <span>Total distribuido</span>
                        <span className="despensa-mono">{formatMoney(totalDesglose)}</span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Edición directa del presupuesto Q1 y Q2 */}
              {itemDetalleVivo.tipo === "categoria" && (
                <div className="despensa-pm-sheet-edit">
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                    <CalendarDays size={14} style={{ color: "var(--sage)" }} />
                    <span>Límite en {MESES_LARGOS[mesSel - 1]} {year}</span>
                  </div>

                  {itemDetalleVivo.editable ? (
                    <>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          <span style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>1ra quincena (Q1)</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.01"
                            placeholder={itemDetalleVivo.q1Evt > 0 ? String(itemDetalleVivo.q1Evt) : "0"}
                            value={editQ1}
                            onChange={(e) => setEditQ1(e.target.value)}
                            className="despensa-mono despensa-pm-sheet-input"
                          />
                        </label>
                        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          <span style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>2da quincena (Q2)</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.01"
                            placeholder={itemDetalleVivo.q2Evt > 0 ? String(itemDetalleVivo.q2Evt) : "0"}
                            value={editQ2}
                            onChange={(e) => setEditQ2(e.target.value)}
                            className="despensa-mono despensa-pm-sheet-input"
                          />
                        </label>
                      </div>
                      {((itemDetalleVivo.q1Evt > 0 && !(itemDetalleVivo.q1Base > 0)) ||
                        (itemDetalleVivo.q2Evt > 0 && !(itemDetalleVivo.q2Base > 0))) && (
                        <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 6 }}>
                          Tomado de Calendario:{" "}
                          {[
                            itemDetalleVivo.q1Evt > 0 && !(itemDetalleVivo.q1Base > 0)
                              ? `Q1 ${formatMoney(itemDetalleVivo.q1Evt)}`
                              : null,
                            itemDetalleVivo.q2Evt > 0 && !(itemDetalleVivo.q2Base > 0)
                              ? `Q2 ${formatMoney(itemDetalleVivo.q2Evt)}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                          . Si escribes un monto manual, reemplaza ese estimado.
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={guardarPresupuestoDetalle}
                        disabled={Boolean(savingKey)}
                        className="despensa-pm-sheet-save-btn"
                      >
                        {guardadoOk ? (
                          <>
                            <Check size={16} strokeWidth={2.6} />
                            <span>Guardado</span>
                          </>
                        ) : savingKey ? (
                          <span>Guardando…</span>
                        ) : (
                          <span>Guardar límite</span>
                        )}
                      </button>
                    </>
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "var(--ink-soft)" }}>
                      <Lock size={13} />
                      <span>
                        {itemDetalleVivo.soloPuntos
                          ? "Este rubro se asigna únicamente mediante canje de puntos."
                          : "Solo lectura en esta vista."}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Movimientos reales del periodo */}
              <div className="despensa-pm-sheet-movs">
                <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)", marginBottom: 8 }}>
                  Movimientos en este periodo ({itemDetalleVivo.movimientos.length})
                </div>
                {itemDetalleVivo.movimientos.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: "var(--ink-soft)", padding: "8px 0" }}>
                    No hay gastos registrados en esta categoría para este periodo.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    {itemDetalleVivo.movimientos.map((mv, i) => (
                      <div key={mv.id || i} className="despensa-pm-mov-row">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: 13.5,
                              fontWeight: 500,
                              color: "var(--ink)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {mv.description || mv.concepto || mv.entidadName || itemDetalleVivo.nombre}
                          </div>
                          <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                            {formatDateShort(mv.date)}
                            {mv.metodoPago ? ` · ${mv.metodoPago}` : ""}
                          </div>
                        </div>
                        <span className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)", flexShrink: 0 }}>
                          {formatMoney(mv.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
