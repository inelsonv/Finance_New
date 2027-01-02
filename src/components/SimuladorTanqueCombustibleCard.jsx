import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronRight,
  Play,
  Pause,
  RotateCcw,
  Check,
  X,
  Calendar,
  AlertTriangle,
} from "lucide-react";
import {
  calcularEstadoTanqueCombustible,
  formatearFechaCortaRD,
  PLAN_COMBUSTIBLE_DEFAULT,
} from "../lib/combustiblePlan";
import { calcularFechaPagoTarjeta } from "../lib/tarjetaCiclos";
import { confirmarCargaCombustible } from "./AvisoCargaCombustible.jsx";
import { addMovimiento, savePlanCombustible } from "../lib/db";
import { IconoCombustible } from "./NavFlatIcons.jsx";

function formatMoney(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return `RD$${v.toLocaleString("es", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

function esActivoVehiculo(a) {
  if (!a) return false;
  if (a.tipo === "Vehículo") return true;
  const txt = `${a.nombre || ""} ${a.marca || ""} ${a.modelo || ""}`;
  return /\b(cr-?v|rav4|tucson|sportage|civic|corolla|sonata|hilux|veh[ií]culo|carro|auto|suv|jeepeta|camioneta|moto|motocicleta)\b/i.test(
    txt
  );
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArc = Math.abs(endAngle - startAngle) > 180 ? 1 : 0;
  const sweep = endAngle >= startAngle ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} ${sweep} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/**
 * Reloj analógico semicircular de combustible (E → 1/2 → F)
 * con aguja animada suavemente, zona de reserva e ícono de surtidor.
 */
function MedidorAgujaCombustible({ nivelPct = 12, recienLlenado = false }) {
  const clamped = Math.max(0, Math.min(100, Number(nivelPct) || 0));
  // Rango angular: -86° (E / 0%) hasta +86° (F / 100%)
  const MIN_ANG = -86;
  const MAX_ANG = 86;
  const angulo = MIN_ANG + (clamped / 100) * (MAX_ANG - MIN_ANG);

  const esReserva = clamped <= 22;
  const esMedioBajo = clamped > 22 && clamped < 50;
  const colorActivo = esReserva
    ? "#dc2626"
    : esMedioBajo
      ? "#d97706"
      : "#16a34a";

  const cx = 140;
  const cy = 132;
  const rArc = 98;
  const reservaEndAng = MIN_ANG + 0.22 * (MAX_ANG - MIN_ANG);

  // 17 marcas radiales (de 0 a 16)
  const ticks = useMemo(() => {
    const arr = [];
    for (let i = 0; i <= 16; i++) {
      const frac = i / 16;
      const a = MIN_ANG + frac * (MAX_ANG - MIN_ANG);
      const isMajor = i % 4 === 0;
      const isHalfMinor = i % 2 === 0 && !isMajor;
      const rOuter = 85;
      const rInner = isMajor ? 71 : isHalfMinor ? 76 : 79;
      const p1 = polarToCartesian(cx, cy, rOuter, a);
      const p2 = polarToCartesian(cx, cy, rInner, a);
      arr.push({
        i,
        p1,
        p2,
        isMajor,
        isReserve: frac <= 0.22,
      });
    }
    return arr;
  }, []);

  const arcTrack = describeArc(cx, cy, rArc, MIN_ANG, MAX_ANG);
  const arcReserve = describeArc(cx, cy, rArc, MIN_ANG, reservaEndAng);
  const arcFill =
    clamped > 1
      ? describeArc(cx, cy, rArc, MIN_ANG, Math.max(MIN_ANG + 1.5, angulo))
      : "";

  return (
    <svg
      viewBox="0 0 280 156"
      width="100%"
      style={{ maxWidth: 270, height: "auto", display: "block", margin: "0 auto", overflow: "visible" }}
      role="img"
      aria-label={`Nivel estimado de combustible: ${clamped}%`}
    >
      {/* Arco base del tablero */}
      <path
        d={arcTrack}
        fill="none"
        stroke="var(--line)"
        strokeWidth="10"
        strokeLinecap="round"
        opacity="0.7"
      />

      {/* Franja fija de reserva (E → 1/4) */}
      <path
        d={arcReserve}
        fill="none"
        stroke="#dc2626"
        strokeWidth="10"
        strokeLinecap="round"
        opacity={esReserva ? 0.45 : 0.22}
      />

      {/* Arco de nivel actual */}
      {arcFill && (
        <path
          d={arcFill}
          fill="none"
          stroke={colorActivo}
          strokeWidth="10"
          strokeLinecap="round"
          style={{
            transition: "stroke 0.35s ease",
          }}
        />
      )}

      {/* Marcas de calibración */}
      {ticks.map((t) => (
        <line
          key={t.i}
          x1={t.p1.x}
          y1={t.p1.y}
          x2={t.p2.x}
          y2={t.p2.y}
          stroke={t.isReserve ? "#dc2626" : "var(--ink-soft)"}
          strokeWidth={t.isMajor ? 2.2 : 1.2}
          strokeLinecap="round"
          opacity={t.isMajor ? 0.85 : 0.45}
        />
      ))}

      {/* Etiquetas E · 1/2 · F */}
      <text
        x="30"
        y="142"
        textAnchor="middle"
        fill={esReserva ? "#dc2626" : "var(--ink-soft)"}
        fontSize="13"
        fontWeight="800"
        style={{ fontFamily: "var(--font-sans, inherit)" }}
      >
        E
      </text>
      <text
        x="140"
        y="55"
        textAnchor="middle"
        fill="var(--ink-soft)"
        fontSize="10.5"
        fontWeight="700"
        style={{ fontFamily: "var(--font-mono, monospace)" }}
      >
        1/2
      </text>
      <text
        x="250"
        y="142"
        textAnchor="middle"
        fill={clamped >= 88 ? "#16a34a" : "var(--ink-soft)"}
        fontSize="13"
        fontWeight="800"
        style={{ fontFamily: "var(--font-sans, inherit)" }}
      >
        F
      </text>

      {/* Ícono de surtidor dentro del dial (se ilumina en reserva o al recién llenar) */}
      <g
        transform="translate(128, 72)"
        style={{
          color: esReserva ? "#dc2626" : recienLlenado ? "#16a34a" : "var(--ink-soft)",
          transition: "color 0.3s ease",
        }}
      >
        <path
          d="M5 19V6.2A1.8 1.8 0 0 1 6.8 4.4h5.4A1.8 1.8 0 0 1 14 6.2V19M3.6 19h11.8"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          x="6.8"
          y="6.8"
          width="5.4"
          height="4"
          rx="0.7"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M14 11.4h1.3a1.5 1.5 0 0 1 1.5 1.5v2.9a1.4 1.4 0 0 0 2.8 0V8.8a1.6 1.6 0 0 0-.48-1.15l-1.9-1.9"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Aguja física pivotada desde el centro del medidor */}
      <g
        style={{
          transformOrigin: `${cx}px ${cy}px`,
          transform: `rotate(${angulo}deg)`,
          transition: "transform 0.8s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {/* Sombra sutil de la aguja */}
        <polygon
          points={`${cx - 3.2},${cy + 8} ${cx + 3.2},${cy + 8} ${cx + 0.9},${cy - 84} ${cx - 0.9},${cy - 84}`}
          fill="rgba(0,0,0,0.12)"
          transform="translate(1.5, 2)"
        />
        {/* Cuerpo cónico de la aguja */}
        <polygon
          points={`${cx - 3.2},${cy + 8} ${cx + 3.2},${cy + 8} ${cx + 0.9},${cy - 84} ${cx - 0.9},${cy - 84}`}
          fill={esReserva ? "#dc2626" : "var(--ink)"}
          style={{ transition: "fill 0.3s ease" }}
        />
        {/* Punta de acento */}
        <polygon
          points={`${cx - 1.4},${cy - 60} ${cx + 1.4},${cy - 60} ${cx + 0.9},${cy - 84} ${cx - 0.9},${cy - 84}`}
          fill={colorActivo}
        />
      </g>

      {/* Pivote metálico central */}
      <circle cx={cx} cy={cy} r="10.5" fill="var(--card)" stroke="var(--line)" strokeWidth="2" />
      <circle cx={cx} cy={cy} r="5.5" fill={colorActivo} style={{ transition: "fill 0.3s ease" }} />
    </svg>
  );
}

export default function SimuladorTanqueCombustibleCard({
  planCombustible = null,
  tarjetas = [],
  movimientos = [],
  diasCobro = [15, 30],
  activos = [],
  onNavigate,
}) {
  const [ahoraTick, setAhoraTick] = useState(() => Date.now());
  const [simIndice, setSimIndice] = useState(null); // null = en vivo, -1 = reserva previa al llenado, 0..N = día del ciclo
  const [reproduciendo, setReproduciendo] = useState(false);
  const [abasteciendoForm, setAbasteciendoForm] = useState(false);
  const [montoInput, setMontoInput] = useState("");
  const [fechaInput, setFechaInput] = useState("");
  const [tarjetaInput, setTarjetaInput] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [errorForm, setErrorForm] = useState("");
  const [flashLleno, setFlashLleno] = useState(false);
  const timerRef = useRef(null);

  // Actualizar nivel en vivo cada 15 minutos
  useEffect(() => {
    const id = setInterval(() => setAhoraTick(Date.now()), 15 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  const estado = useMemo(
    () =>
      calcularEstadoTanqueCombustible({
        config: planCombustible,
        tarjetas,
        movimientos,
        diasCobro,
        ahoraDate: new Date(ahoraTick),
      }),
    [planCombustible, tarjetas, movimientos, diasCobro, ahoraTick]
  );

  const vehiculoPrincipal = useMemo(
    () => (activos || []).find(esActivoVehiculo) || null,
    [activos]
  );

  const tarjetasCredito = useMemo(
    () =>
      (tarjetas || []).filter(
        (t) => t.estado !== "Cancelada" && (t.tipoTarjeta || "Crédito") !== "Débito"
      ),
    [tarjetas]
  );

  // Reproducción paso a paso: arranca en reserva (-1), sube la aguja al día 0 (lleno) y baja día a día hasta el próximo abastecimiento
  useEffect(() => {
    if (!reproduciendo) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const total = estado.diasCiclo.length - 1;
    const delay = simIndice === -1 ? 520 : simIndice === 0 ? 1150 : 820;

    timerRef.current = setTimeout(() => {
      setSimIndice((prev) => {
        if (prev === null || prev < 0) return 0;
        if (prev >= total) {
          setReproduciendo(false);
          return total;
        }
        return prev + 1;
      });
    }, delay);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [reproduciendo, simIndice, estado.diasCiclo.length]);

  const iniciarSimulacion = () => {
    if (reproduciendo) {
      setReproduciendo(false);
      return;
    }
    setAbasteciendoForm(false);
    // Empieza en reserva para que el usuario vea claramente subir la aguja al echar gasolina
    setSimIndice(-1);
    setReproduciendo(true);
  };

  const volverEnVivo = () => {
    setReproduciendo(false);
    setSimIndice(null);
  };

  const abrirAbastecer = () => {
    setReproduciendo(false);
    setSimIndice(null);
    const montoDefault =
      estado.semanaActualPendiente?.montoSugerido ||
      estado.planActual.montoSugeridoPendiente ||
      estado.planActual.montoBasePorCarga ||
      2500;
    setMontoInput(String(montoDefault));
    setFechaInput(estado.hoy);
    setTarjetaInput(
      estado.planActual.tarjeta?.id || tarjetasCredito[0]?.id || ""
    );
    setErrorForm("");
    setAbasteciendoForm(true);
  };

  const handleConfirmarAbastecimiento = async (e) => {
    e.preventDefault();
    const montoNum = Number(montoInput);
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      setErrorForm("Ingresa un monto válido.");
      return;
    }
    if (
      !(await confirmarCargaCombustible({
        config: planCombustible,
        monto: montoNum,
        fecha: fechaInput || estado.hoy,
        conTarjeta: Boolean(tarjetaInput),
        tarjetas,
        movimientos,
        diasCobro,
      }))
    ) {
      return;
    }
    setGuardando(true);
    setErrorForm("");
    try {
      // Si el plan aún no estaba activo, lo activamos automáticamente con los valores por defecto
      if (!planCombustible?.activo) {
        await savePlanCombustible({
          ...PLAN_COMBUSTIBLE_DEFAULT,
          ...(planCombustible || {}),
          activo: true,
          tarjetaId: tarjetaInput || tarjetasCredito[0]?.id || "",
        });
      }

      const tarjetaSel = tarjetasCredito.find((t) => t.id === tarjetaInput) || null;
      const fechaUso = fechaInput || estado.hoy;
      const fechaPagoTarjeta = tarjetaSel
        ? calcularFechaPagoTarjeta(tarjetaSel, fechaUso)?.fechaPagoStr || null
        : null;

      await addMovimiento({
        type: "Gasto",
        category: estado.planActual.config.categoriaNombre || "Combustible",
        amount: montoNum,
        description: `Abastecimiento semanal trabajo${
          estado.semanaActualPendiente
            ? ` (Sem. ${estado.semanaActualPendiente.numero})`
            : ""
        }`,
        date: fechaUso,
        clasificacion: "Variable",
        metodoPago: tarjetaSel ? "Tarjeta de crédito" : "Efectivo",
        tarjetaId: tarjetaSel ? tarjetaSel.id : null,
        tarjetaNombre: tarjetaSel ? tarjetaSel.alias || tarjetaSel.nombre || "" : "",
        monedaTarjeta: tarjetaSel ? "RDS" : null,
        fechaPagoTarjeta,
        combustibleTipo: "trabajo",
        combustibleSemanaKey: estado.semanaActualPendiente?.semanaKey || null,
        origen: "plan_combustible",
      });

      setAbasteciendoForm(false);
      setAhoraTick(Date.now());
      // Animación visual: mostrar subida a lleno
      setFlashLleno(true);
      setTimeout(() => setFlashLleno(false), 2600);
    } catch (err) {
      setErrorForm(err?.message || "No se pudo registrar el abastecimiento.");
    } finally {
      setGuardando(false);
    }
  };

  // Valores mostrados en el medidor (en vivo vs simulación)
  const enSimulacion = simIndice !== null;
  const diaSim =
    enSimulacion && simIndice >= 0
      ? estado.diasCiclo[Math.min(simIndice, estado.diasCiclo.length - 1)]
      : null;

  const nivelMostrado = flashLleno
    ? 100
    : enSimulacion
      ? simIndice < 0
        ? estado.reservaPct
        : diaSim?.nivelPct ?? estado.reservaPct
      : estado.nivelPctVivo;

  const montoRestanteMostrado = flashLleno
    ? Math.round(Number(montoInput) || estado.montoCarga)
    : enSimulacion
      ? simIndice < 0
        ? 0
        : diaSim?.montoRestante ?? 0
      : estado.montoRestanteVivo;

  const recienLlenado = flashLleno || (enSimulacion && simIndice === 0);

  const textoEstadoNivel = recienLlenado
    ? `Tanque abastecido (+${formatMoney(estado.montoCarga)})`
    : nivelMostrado <= 22
      ? estado.esReal || enSimulacion
        ? "En reserva · toca abastecer"
        : "Sin carga registrada en este ciclo"
      : nivelMostrado < 50
        ? "Consumo avanzado · medio tanque"
        : "Nivel óptimo de rutina";

  const colorTextoEstado = recienLlenado
    ? "var(--sage)"
    : nivelMostrado <= 22
      ? "var(--stamp)"
      : nivelMostrado < 50
        ? "var(--amber)"
        : "var(--sage)";

  const tituloVehiculo = vehiculoPrincipal
    ? [vehiculoPrincipal.marca, vehiculoPrincipal.modelo].filter(Boolean).join(" ") ||
      vehiculoPrincipal.nombre
    : "Vehículo · Rutina laboral";

  const pctMesUsado = estado.planActual.porcentajeUsado;

  return (
    <section
      className="despensa-perfil-card"
      style={{
        padding: "16px 18px",
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
      aria-label="Simulador de combustible del vehículo"
    >
      {/* Encabezado limpio sin píldoras */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: "var(--paper)",
              border: "1px solid var(--line)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: nivelMostrado <= 22 ? "var(--stamp)" : "var(--sage)",
              flexShrink: 0,
            }}
          >
            <IconoCombustible size={18} active={nivelMostrado > 22} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2
              className="despensa-tab-font"
              style={{
                margin: 0,
                fontSize: 15,
                fontWeight: 700,
                color: "var(--ink)",
                lineHeight: 1.25,
              }}
            >
              Combustible del vehículo
            </h2>
            <div
              style={{
                fontSize: 12,
                color: "var(--ink-soft)",
                display: "flex",
                alignItems: "center",
                gap: 6,
                flexWrap: "wrap",
                marginTop: 2,
              }}
            >
              <span>{tituloVehiculo}</span>
              <span aria-hidden="true">·</span>
              <span>
                {enSimulacion
                  ? simIndice < 0
                    ? "Simulación: antes de llenar"
                    : `Simulación: ${diaSim?.fechaCorta}`
                  : estado.esReal
                    ? "En vivo"
                    : "Vista previa semanal"}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate && onNavigate("combustible")}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: "6px 10px",
            borderRadius: 8,
            border: "1px solid var(--line)",
            background: "var(--paper)",
            color: "var(--ink)",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
            whiteSpace: "nowrap",
            flexShrink: 0,
          }}
        >
          Plan y cortes
          <ChevronRight size={14} />
        </button>
      </div>

      {/* Cuerpo principal: Medidor de aguja + Datos del ciclo */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
          gap: 18,
          alignItems: "center",
        }}
      >
        {/* Columna izquierda: Reloj con aguja y lectura numérica */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "6px 4px 2px",
          }}
        >
          <MedidorAgujaCombustible
            nivelPct={nivelMostrado}
            recienLlenado={recienLlenado}
          />

          <div
            style={{
              marginTop: -4,
              display: "flex",
              alignItems: "baseline",
              gap: 8,
              justifyContent: "center",
            }}
          >
            <span
              className="despensa-mono"
              style={{
                fontSize: 24,
                fontWeight: 800,
                color: "var(--ink)",
                fontVariantNumeric: "tabular-nums",
                letterSpacing: "-0.02em",
              }}
            >
              {nivelMostrado}%
            </span>
            <span
              className="despensa-mono"
              style={{
                fontSize: 12.5,
                color: "var(--ink-soft)",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              ~{formatMoney(montoRestanteMostrado)} de {formatMoney(estado.montoCarga)}
            </span>
          </div>

          <div
            style={{
              marginTop: 4,
              fontSize: 12,
              fontWeight: 600,
              color: colorTextoEstado,
              textAlign: "center",
            }}
          >
            {textoEstadoNivel}
          </div>
        </div>

        {/* Columna derecha: Resumen limpio con divisores suaves + acción rápida */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              gap: 8,
              paddingBottom: 8,
              borderBottom: "1px solid var(--line)",
            }}
          >
            <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>
              {estado.esReal ? "Última carga (trabajo)" : "Carga semanal sugerida"}
            </span>
            <span
              className="despensa-mono"
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: "var(--ink)",
                fontVariantNumeric: "tabular-nums",
                textAlign: "right",
              }}
            >
              {formatMoney(estado.montoCarga)} · {formatearFechaCortaRD(estado.fechaInicioCiclo)}
            </span>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              gap: 8,
              paddingBottom: 8,
              borderBottom: "1px solid var(--line)",
            }}
          >
            <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>
              Próximo abastecimiento
            </span>
            <div style={{ textAlign: "right" }}>
              <div
                className="despensa-mono"
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: estado.diasRestantes <= 1 ? "var(--amber)" : "var(--ink)",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {formatearFechaCortaRD(estado.fechaFinCiclo)}
                {estado.diasRestantes === 0
                  ? " · Hoy"
                  : estado.diasRestantes === 1
                    ? " · Mañana"
                    : ` · En ${estado.diasRestantes}d`}
              </div>
              {estado.proximaCargaSemana?.movidaPorFeriado && (
                <div style={{ fontSize: 11, color: "var(--amber)", marginTop: 1 }}>
                  Movida por feriado RD ({estado.proximaCargaSemana.motivoFeriado})
                </div>
              )}
            </div>
          </div>

          {/* Presupuesto mensual de trabajo */}
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                fontSize: 12,
              }}
            >
              <span style={{ color: "var(--ink-soft)" }}>Presupuesto trabajo (mes)</span>
              <span
                className="despensa-mono"
                style={{
                  fontWeight: 700,
                  color: estado.planActual.presupuestoAgotado
                    ? "var(--stamp)"
                    : "var(--ink)",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {formatMoney(estado.planActual.restantePresupuesto)} libres /{" "}
                {formatMoney(estado.planActual.presupuestoMensual)}
              </span>
            </div>
            <div
              style={{
                height: 5,
                borderRadius: 999,
                background: "var(--line)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${Math.min(100, pctMesUsado)}%`,
                  height: "100%",
                  borderRadius: 999,
                  background: estado.planActual.presupuestoAgotado
                    ? "var(--stamp)"
                    : "var(--sage)",
                  transition: "width 0.4s ease",
                }}
              />
            </div>
          </div>

          {/* Acciones principales */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 2 }}>
            <button
              type="button"
              onClick={abrirAbastecer}
              style={{
                flex: "1 1 135px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                padding: "9px 14px",
                borderRadius: 9,
                border: "none",
                background: "var(--sage)",
                color: "#ffffff",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              <IconoCombustible size={15} active />
              Abastecer ahora
            </button>

            <button
              type="button"
              onClick={iniciarSimulacion}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                padding: "9px 13px",
                borderRadius: 9,
                border: "1px solid var(--line)",
                background: reproduciendo ? "rgba(37, 99, 235, 0.1)" : "var(--paper)",
                color: reproduciendo ? "var(--blue)" : "var(--ink)",
                fontSize: 12.5,
                fontWeight: 600,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {reproduciendo ? <Pause size={14} /> : <Play size={14} />}
              {reproduciendo ? "Pausar" : "Simular ciclo"}
            </button>

            {enSimulacion && (
              <button
                type="button"
                onClick={volverEnVivo}
                title="Volver al estado en vivo"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 5,
                  padding: "9px 11px",
                  borderRadius: 9,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink-soft)",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                <RotateCcw size={13} />
                En vivo
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Formulario rápido inline para registrar carga de gasolina y subir la aguja */}
      {abasteciendoForm && (
        <form
          onSubmit={handleConfirmarAbastecimiento}
          style={{
            paddingTop: 12,
            borderTop: "1px solid var(--line)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>
              Registrar abastecimiento (rutina trabajo)
            </span>
            <button
              type="button"
              onClick={() => setAbasteciendoForm(false)}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--ink-soft)",
                cursor: "pointer",
                padding: 4,
                display: "inline-flex",
              }}
              aria-label="Cerrar formulario"
            >
              <X size={15} />
            </button>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
              gap: 8,
            }}
          >
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, color: "var(--ink-soft)" }}>
              Monto (RD$)
              <input
                type="number"
                step="1"
                min="1"
                value={montoInput}
                onChange={(e) => setMontoInput(e.target.value)}
                className="despensa-mono"
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, color: "var(--ink-soft)" }}>
              Fecha
              <input
                type="date"
                value={fechaInput}
                onChange={(e) => setFechaInput(e.target.value)}
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  fontSize: 12.5,
                }}
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, color: "var(--ink-soft)" }}>
              Tarjeta de crédito
              <select
                value={tarjetaInput}
                onChange={(e) => setTarjetaInput(e.target.value)}
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  fontSize: 12.5,
                }}
              >
                <option value="">Efectivo / Sin tarjeta</option>
                {tarjetasCredito.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.alias || t.nombre}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {errorForm && (
            <div style={{ fontSize: 12, color: "var(--stamp)", display: "flex", alignItems: "center", gap: 5 }}>
              <AlertTriangle size={13} /> {errorForm}
            </div>
          )}

          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={() => setAbasteciendoForm(false)}
              style={{
                padding: "7px 12px",
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                color: "var(--ink-soft)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "7px 14px",
                borderRadius: 8,
                border: "none",
                background: "var(--sage)",
                color: "#ffffff",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: guardando ? "wait" : "pointer",
              }}
            >
              <Check size={14} />
              {guardando ? "Registrando…" : "Confirmar carga"}
            </button>
          </div>
        </form>
      )}

      {/* Línea de tiempo interactiva día a día hasta el próximo abastecimiento */}
      <div
        style={{
          paddingTop: 12,
          borderTop: "1px solid var(--line)",
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            fontSize: 11.5,
            color: "var(--ink-soft)",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Calendar size={12} />
            Consumo progresivo del ciclo (toca un día para ver la aguja)
          </span>
          <span className="despensa-mono" style={{ fontVariantNumeric: "tabular-nums" }}>
            {estado.totalDias} días
          </span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${estado.diasCiclo.length}, minmax(0, 1fr))`,
            gap: 4,
          }}
        >
          {estado.diasCiclo.map((dia) => {
            const seleccionado = enSimulacion
              ? simIndice === dia.index
              : estado.esReal && dia.esHoy;
            const barColor =
              dia.nivelPct <= 22
                ? "#dc2626"
                : dia.nivelPct < 50
                  ? "#d97706"
                  : "#16a34a";

            return (
              <button
                key={dia.dateStr}
                type="button"
                onClick={() => {
                  setReproduciendo(false);
                  setSimIndice(dia.index);
                }}
                title={`${dia.fechaCorta}: ${dia.nivelPct}% (~${formatMoney(dia.montoRestante)})${
                  dia.feriado ? ` · Feriado RD: ${dia.feriado}` : ""
                }`}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 4,
                  padding: "6px 2px",
                  borderRadius: 8,
                  border: seleccionado
                    ? "1.5px solid var(--sage)"
                    : "1px solid transparent",
                  background: seleccionado ? "var(--paper)" : "transparent",
                  color: seleccionado ? "var(--ink)" : "var(--ink-soft)",
                  cursor: "pointer",
                  minWidth: 0,
                  transition: "background 0.15s ease, border-color 0.15s ease",
                }}
              >
                {/* Mini barra vertical del nivel de gasolina ese día */}
                <div
                  style={{
                    width: 8,
                    height: 26,
                    borderRadius: 999,
                    background: "var(--line)",
                    display: "flex",
                    alignItems: "flex-end",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      height: `${dia.nivelPct}%`,
                      background: barColor,
                      borderRadius: 999,
                      opacity: seleccionado ? 1 : 0.7,
                      transition: "height 0.3s ease",
                    }}
                  />
                </div>

                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: seleccionado || dia.esInicio || dia.esFin ? 700 : 500,
                    color: dia.esFin
                      ? "var(--amber)"
                      : dia.esInicio
                        ? "var(--sage)"
                        : seleccionado
                          ? "var(--ink)"
                          : "var(--ink-soft)",
                    lineHeight: 1.1,
                    whiteSpace: "nowrap",
                  }}
                >
                  {dia.diaCorto}
                </span>

                <span
                  className="despensa-mono"
                  style={{
                    fontSize: 9.5,
                    color: "var(--ink-soft)",
                    fontVariantNumeric: "tabular-nums",
                    lineHeight: 1,
                  }}
                >
                  {dia.esInicio ? "↑" : dia.esFin ? "Próx" : `${dia.nivelPct}%`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
