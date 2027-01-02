import React, { useMemo, useState } from "react";
import {
  Fuel,
  Calendar,
  CreditCard,
  Bell,
  BellOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Settings2,
  Plus,
  X,
  ArrowRight,
  AlertTriangle,
  Sparkles,
  Check,
  Briefcase,
  Compass,
} from "lucide-react";
import { addMovimiento, savePlanCombustible } from "../lib/db";
import { calcularFechaPagoTarjeta } from "../lib/tarjetaCiclos";
import { fechaStrEnZona } from "../lib/quincenaConfig";
import { confirmarCargaCombustible } from "./AvisoCargaCombustible.jsx";
import {
  PLAN_COMBUSTIBLE_DEFAULT,
  generarPlanMensualCombustible,
  formatearFechaCortaRD,
  formatearDiaMesRD,
  nombreMesAnioRD,
  nombreDiaSemanaRD,
} from "../lib/combustiblePlan";

function formatMoney(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return `RD$${v.toLocaleString("es", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

const DIAS_LABORABLES = [
  { value: 1, label: "Lunes" },
  { value: 2, label: "Martes" },
  { value: 3, label: "Miércoles" },
  { value: 4, label: "Jueves" },
  { value: 5, label: "Viernes" },
  { value: 6, label: "Sábado" },
];

export default function PlanCombustibleCard({
  planCombustible = null,
  tarjetas = [],
  movimientos = [],
  diasCobro = [15, 30],
  categoriasGasto = [],
}) {
  const hoyStr = useMemo(() => fechaStrEnZona(new Date()), []);
  const hoyPartes = useMemo(() => {
    const [y, m] = hoyStr.split("-").map(Number);
    return { year: y || new Date().getFullYear(), month: m || new Date().getMonth() + 1 };
  }, [hoyStr]);

  const [mesVista, setMesVista] = useState(hoyPartes);
  const [editandoConfig, setEditandoConfig] = useState(false);
  const [guardandoConfig, setGuardandoConfig] = useState(false);
  const [configError, setConfigError] = useState("");
  const [draft, setDraft] = useState(null);
  const [nuevoFeriadoExtra, setNuevoFeriadoExtra] = useState("");

  // Registro rápido de carga desde una semana o extra
  const [registrandoSemana, setRegistrandoSemana] = useState(null); // semana object o "extra"
  const [regMonto, setRegMonto] = useState("");
  const [regFecha, setRegFecha] = useState(hoyStr);
  const [regTipo, setRegTipo] = useState("trabajo"); // "trabajo" | "extra"
  const [regTarjetaId, setRegTarjetaId] = useState("");
  const [regNota, setRegNota] = useState("");
  const [regGuardando, setRegGuardando] = useState(false);
  const [regError, setRegError] = useState("");
  const [regAviso, setRegAviso] = useState("");

  const tarjetasCreditoActivas = useMemo(
    () =>
      (tarjetas || []).filter(
        (t) => t.estado !== "Cancelada" && (t.tipoTarjeta || "Crédito") !== "Débito"
      ),
    [tarjetas]
  );

  const categoriaCombustibleDefault = useMemo(() => {
    const match = (categoriasGasto || []).find((c) =>
      /^(combustible|gasolina)$/i.test(String(c?.nombre || "").trim())
    );
    return match?.nombre || "Combustible";
  }, [categoriasGasto]);

  const configEfectiva = useMemo(
    () => ({
      ...PLAN_COMBUSTIBLE_DEFAULT,
      categoriaNombre: categoriaCombustibleDefault,
      tarjetaId: tarjetasCreditoActivas[0]?.id || "",
      ...(planCombustible || {}),
    }),
    [planCombustible, categoriaCombustibleDefault, tarjetasCreditoActivas]
  );

  const plan = useMemo(
    () =>
      generarPlanMensualCombustible({
        config: configEfectiva,
        year: mesVista.year,
        month: mesVista.month,
        tarjetas,
        movimientos,
        diasCobro,
        hoyStr,
      }),
    [configEfectiva, mesVista.year, mesVista.month, tarjetas, movimientos, diasCobro, hoyStr]
  );

  const abrirConfig = (activarPorDefecto = false) => {
    setDraft({
      ...configEfectiva,
      activo: activarPorDefecto ? true : Boolean(configEfectiva.activo),
      presupuestoMensual: String(configEfectiva.presupuestoMensual || 10000),
      cargasPorMes: Number(configEfectiva.cargasPorMes) || 4,
      diaSemanaObjetivo: Number.isInteger(Number(configEfectiva.diaSemanaObjetivo))
        ? Number(configEfectiva.diaSemanaObjetivo)
        : 1,
      moverSiFeriadoRD: configEfectiva.moverSiFeriadoRD !== false,
      tarjetaId: configEfectiva.tarjetaId || tarjetasCreditoActivas[0]?.id || "",
      notificarHastaAgotar: configEfectiva.notificarHastaAgotar !== false,
      notificarDiaAntes: configEfectiva.notificarDiaAntes !== false,
      feriadosExtra: Array.isArray(configEfectiva.feriadosExtra)
        ? [...configEfectiva.feriadosExtra]
        : [],
    });
    setConfigError("");
    setNuevoFeriadoExtra("");
    setEditandoConfig(true);
  };

  const handleGuardarConfig = async () => {
    if (!draft) return;
    const montoNum = Number(draft.presupuestoMensual);
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      setConfigError("Ingresa un presupuesto mensual mayor a 0 (ej. 10000).");
      return;
    }
    setGuardandoConfig(true);
    setConfigError("");
    try {
      await savePlanCombustible({
        activo: Boolean(draft.activo),
        presupuestoMensual: Math.round(montoNum * 100) / 100,
        cargasPorMes: Math.max(1, Math.min(5, Number(draft.cargasPorMes) || 4)),
        diaSemanaObjetivo: Number(draft.diaSemanaObjetivo) || 1,
        moverSiFeriadoRD: Boolean(draft.moverSiFeriadoRD),
        tarjetaId: draft.tarjetaId || "",
        categoriaNombre: draft.categoriaNombre || categoriaCombustibleDefault,
        notificarHastaAgotar: Boolean(draft.notificarHastaAgotar),
        notificarDiaAntes: Boolean(draft.notificarDiaAntes),
        feriadosExtra: Array.isArray(draft.feriadosExtra) ? draft.feriadosExtra : [],
      });
      setEditandoConfig(false);
    } catch (err) {
      setConfigError(err?.message || "No se pudo guardar el plan de combustible.");
    } finally {
      setGuardandoConfig(false);
    }
  };

  const cambiarMes = (delta) => {
    setMesVista((prev) => {
      let m = prev.month + delta;
      let y = prev.year;
      if (m < 1) {
        m = 12;
        y -= 1;
      } else if (m > 12) {
        m = 1;
        y += 1;
      }
      return { year: y, month: m };
    });
  };

  const abrirRegistroCarga = (semana) => {
    setRegistrandoSemana(semana);
    setRegError("");
    setRegAviso("");
    if (semana === "extra") {
      setRegTipo("extra");
      setRegMonto("");
      setRegFecha(hoyStr);
      setRegTarjetaId(plan.tarjeta?.id || "");
      setRegNota("Viaje fuera de rutina");
    } else {
      setRegTipo("trabajo");
      const sugerido = semana.montoSugerido > 0 ? semana.montoSugerido : semana.montoPlan;
      setRegMonto(sugerido > 0 ? String(sugerido) : "");
      setRegFecha(semana.diffHoy === 0 ? hoyStr : semana.fechaRecomendada || hoyStr);
      setRegTarjetaId(plan.tarjeta?.id || "");
      setRegNota(`Combustible trabajo · Semana ${semana.numero}`);
    }
  };

  const handleConfirmarCarga = async () => {
    const montoNum = Number(regMonto);
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      setRegError("Ingresa un monto válido para la carga.");
      return;
    }
    if (
      regTipo === "trabajo" &&
      !(await confirmarCargaCombustible({
        config: planCombustible,
        monto: montoNum,
        fecha: regFecha || hoyStr,
        conTarjeta: Boolean(regTarjetaId),
        tarjetas,
        movimientos,
        diasCobro,
      }))
    ) {
      return;
    }
    setRegGuardando(true);
    setRegError("");
    try {
      const tarjetaSel = regTarjetaId
        ? tarjetasCreditoActivas.find((t) => t.id === regTarjetaId) || null
        : null;
      const usaTarjeta = Boolean(tarjetaSel);
      const fecha = regFecha || hoyStr;
      const ciclo = usaTarjeta ? calcularFechaPagoTarjeta(tarjetaSel, fecha) : null;

      await addMovimiento({
        type: "Gasto",
        category: configEfectiva.categoriaNombre || "Combustible",
        amount: Math.round(montoNum * 100) / 100,
        description:
          regNota.trim() ||
          (regTipo === "trabajo" ? "Combustible trabajo (rutina)" : "Combustible viaje extra"),
        date: fecha,
        clasificacion: regTipo === "trabajo" ? "Fijo" : "Variable",
        metodoPago: usaTarjeta ? "Tarjeta de crédito" : "Efectivo",
        tarjetaId: usaTarjeta ? tarjetaSel.id : null,
        tarjetaNombre: usaTarjeta ? tarjetaSel.alias || tarjetaSel.nombre || "Tarjeta" : "",
        monedaTarjeta: usaTarjeta ? "RDS" : null,
        fechaPagoTarjeta: usaTarjeta ? ciclo?.fechaPagoStr || null : null,
        combustibleTipo: regTipo,
        combustibleSemanaKey:
          regTipo === "trabajo" && registrandoSemana && registrandoSemana !== "extra"
            ? registrandoSemana.semanaKey
            : null,
        origen: "plan-combustible",
      });

      setRegAviso(
        usaTarjeta && ciclo?.fechaPagoStr
          ? `Carga registrada (${formatMoney(montoNum)}). Entra al pago de tarjeta del ${formatearDiaMesRD(ciclo.fechaPagoStr)}.`
          : `Carga registrada (${formatMoney(montoNum)}).`
      );
      setRegistrandoSemana(null);
      setTimeout(() => setRegAviso(""), 5500);
    } catch (err) {
      setRegError(err?.message || "No se pudo registrar el gasto de combustible.");
    } finally {
      setRegGuardando(false);
    }
  };

  // Vista compacta si aún no está activado y no estamos editando
  if (!planCombustible?.activo && !editandoConfig) {
    return (
      <section
        id="plan-combustible-card"
        className="despensa-perfil-card"
        aria-label="Plan semanal de combustible para trabajo"
        style={{ padding: "16px 18px" }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0, flex: 1 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                background: "var(--blue-bg)",
                color: "var(--blue)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Fuel size={19} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="despensa-tab-font despensa-perfil-kpi-title">
                Plan semanal de combustible (Trabajo)
              </div>
              <div className="despensa-perfil-kpi-sub">
                Divide tu presupuesto mensual (ej. RD$10,000 en 4 semanas), ajusta lunes feriados en RD al martes y proyecta cuántas cargas caen antes o después del corte de tu tarjeta.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => abrirConfig(true)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              borderRadius: 9,
              border: "none",
              background: "var(--sage)",
              color: "#ffffff",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <Sparkles size={14} />
            <span>Activar plan</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      id="plan-combustible-card"
      className="despensa-perfil-card"
      aria-label="Plan semanal de combustible para trabajo"
      style={{ padding: "16px 18px" }}
    >
      {/* Cabecera */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
          marginBottom: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: plan.presupuestoAgotado ? "var(--sage-bg)" : "var(--blue-bg)",
              color: plan.presupuestoAgotado ? "var(--sage)" : "var(--blue)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Fuel size={18} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="despensa-tab-font despensa-perfil-kpi-title" style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
              <span>Combustible · Rutina Trabajo</span>
              {configEfectiva.notificarHastaAgotar && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 10.5,
                    fontWeight: 600,
                    padding: "2px 7px",
                    borderRadius: 999,
                    background: plan.presupuestoAgotado ? "var(--sage-bg)" : "var(--blue-bg)",
                    color: plan.presupuestoAgotado ? "var(--sage)" : "var(--blue)",
                  }}
                >
                  {plan.presupuestoAgotado ? <BellOff size={10} /> : <Bell size={10} />}
                  {plan.presupuestoAgotado ? "Presupuesto completado" : "Alertas activas"}
                </span>
              )}
            </div>
            <div className="despensa-perfil-kpi-sub">
              {formatMoney(plan.presupuestoMensual)}/mes ÷ {plan.cargasPorMes} semanas ({formatMoney(plan.montoBasePorCarga)}/sem) ·{" "}
              {nombreDiaSemanaRD(configEfectiva.diaSemanaObjetivo)}
              {configEfectiva.moverSiFeriadoRD ? " (feriado RD → siguiente laborable)" : ""}
              {plan.tarjeta
                ? ` · ${plan.tarjeta.alias || plan.tarjeta.nombre}${plan.tarjeta.fechaCorte ? ` (corte día ${plan.tarjeta.fechaCorte})` : ""}`
                : ""}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 2,
              background: "var(--paper)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              padding: "2px 4px",
            }}
          >
            <button
              type="button"
              onClick={() => cambiarMes(-1)}
              aria-label="Mes anterior"
              style={{
                width: 24,
                height: 24,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                background: "transparent",
                border: "none",
                color: "var(--ink-soft)",
                cursor: "pointer",
              }}
            >
              <ChevronLeft size={14} />
            </button>
            <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink)", padding: "0 4px", whiteSpace: "nowrap" }}>
              {nombreMesAnioRD(mesVista.year, mesVista.month)}
            </span>
            <button
              type="button"
              onClick={() => cambiarMes(1)}
              aria-label="Mes siguiente"
              style={{
                width: 24,
                height: 24,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                background: "transparent",
                border: "none",
                color: "var(--ink-soft)",
                cursor: "pointer",
              }}
            >
              <ChevronRight size={14} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => (editandoConfig ? setEditandoConfig(false) : abrirConfig(false))}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "6px 10px",
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: editandoConfig ? "var(--ink)" : "var(--paper)",
              color: editandoConfig ? "var(--paper)" : "var(--ink)",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {editandoConfig ? <X size={13} /> : <Settings2 size={13} />}
            <span>{editandoConfig ? "Cerrar" : "Configurar"}</span>
          </button>
        </div>
      </div>

      {/* Panel de configuración inline */}
      {editandoConfig && draft && (
        <div
          style={{
            padding: 13,
            borderRadius: 12,
            border: "1px solid var(--line)",
            background: "var(--paper)",
            marginBottom: 14,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>
              Configuración de abastecimiento (viajes al trabajo)
            </span>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--ink)", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(draft.activo)}
                onChange={(e) => setDraft({ ...draft, activo: e.target.checked })}
                style={{ accentColor: "var(--sage)" }}
              />
              Plan activo
            </label>
          </div>

          <div
            className="despensa-formgrid"
            style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}
          >
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>
                Presupuesto mensual trabajo (RD$)
              </div>
              <input
                type="number"
                step="100"
                min="0"
                value={draft.presupuestoMensual}
                onChange={(e) => setDraft({ ...draft, presupuestoMensual: e.target.value })}
                style={{
                  width: "100%",
                  padding: "7px 9px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--ink)",
                  fontSize: 13,
                }}
              />
            </div>

            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>
                Cargas al mes ({formatMoney((Number(draft.presupuestoMensual) || 0) / (Number(draft.cargasPorMes) || 4))}/sem)
              </div>
              <select
                value={draft.cargasPorMes}
                onChange={(e) => setDraft({ ...draft, cargasPorMes: Number(e.target.value) })}
                style={{
                  width: "100%",
                  padding: "7px 9px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--ink)",
                  fontSize: 13,
                }}
              >
                {[2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} semanas ({n} cargas)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>
                Día habitual de abastecer
              </div>
              <select
                value={draft.diaSemanaObjetivo}
                onChange={(e) => setDraft({ ...draft, diaSemanaObjetivo: Number(e.target.value) })}
                style={{
                  width: "100%",
                  padding: "7px 9px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--ink)",
                  fontSize: 13,
                }}
              >
                {DIAS_LABORABLES.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>
                Tarjeta de crédito vinculada
              </div>
              <select
                value={draft.tarjetaId}
                onChange={(e) => setDraft({ ...draft, tarjetaId: e.target.value })}
                style={{
                  width: "100%",
                  padding: "7px 9px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--ink)",
                  fontSize: 13,
                }}
              >
                <option value="">Sin tarjeta vinculada</option>
                {tarjetasCreditoActivas.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.alias || t.nombre}
                    {t.fechaCorte ? ` · Corte ${t.fechaCorte}` : ""}
                    {t.fechaPago ? ` / Pago ${t.fechaPago}` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, color: "var(--ink)" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(draft.moverSiFeriadoRD)}
                onChange={(e) => setDraft({ ...draft, moverSiFeriadoRD: e.target.checked })}
                style={{ accentColor: "var(--sage)" }}
              />
              <span>
                Ajustar feriados oficiales de República Dominicana (Ley 139-97): si cae lunes feriado, mover al martes y volver al lunes la semana siguiente.
              </span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(draft.notificarHastaAgotar)}
                onChange={(e) => setDraft({ ...draft, notificarHastaAgotar: e.target.checked })}
                style={{ accentColor: "var(--sage)" }}
              />
              <span>
                Enviar recordatorios semanales en Alertas hasta agotar el presupuesto mensual de trabajo.
              </span>
            </label>
          </div>

          {/* Días libres / feriados extra opcionales */}
          <div>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 4 }}>
              Días libres o feriados adicionales (opcional, ej. vacaciones):
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <input
                type="date"
                value={nuevoFeriadoExtra}
                onChange={(e) => setNuevoFeriadoExtra(e.target.value)}
                style={{
                  padding: "5px 8px",
                  borderRadius: 7,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--ink)",
                  fontSize: 12,
                }}
              />
              <button
                type="button"
                onClick={() => {
                  if (!nuevoFeriadoExtra) return;
                  if (!draft.feriadosExtra.includes(nuevoFeriadoExtra)) {
                    setDraft({
                      ...draft,
                      feriadosExtra: [...draft.feriadosExtra, nuevoFeriadoExtra].sort(),
                    });
                  }
                  setNuevoFeriadoExtra("");
                }}
                style={{
                  padding: "5px 10px",
                  borderRadius: 7,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--ink)",
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                + Agregar fecha
              </button>
              {draft.feriadosExtra.map((f) => (
                <span
                  key={f}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "3px 7px",
                    borderRadius: 999,
                    background: "var(--amber-bg)",
                    color: "var(--amber)",
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                >
                  {formatearFechaCortaRD(f)}
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        feriadosExtra: draft.feriadosExtra.filter((x) => x !== f),
                      })
                    }
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "var(--amber)",
                      cursor: "pointer",
                      padding: 0,
                      display: "inline-flex",
                    }}
                    aria-label={`Quitar ${f}`}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {configError && (
            <div style={{ fontSize: 11.5, color: "var(--stamp)", display: "flex", alignItems: "center", gap: 5 }}>
              <AlertTriangle size={13} /> {configError}
            </div>
          )}

          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              disabled={guardandoConfig}
              onClick={handleGuardarConfig}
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
                fontWeight: 600,
                cursor: guardandoConfig ? "wait" : "pointer",
              }}
            >
              <Check size={13} />
              {guardandoConfig ? "Guardando…" : "Guardar plan"}
            </button>
            <button
              type="button"
              onClick={() => setEditandoConfig(false)}
              style={{
                padding: "7px 12px",
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--ink-soft)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Aviso de confirmación al registrar una carga */}
      {regAviso && (
        <div
          style={{
            marginBottom: 12,
            padding: "9px 12px",
            borderRadius: 9,
            background: "var(--sage-bg)",
            border: "1px solid var(--sage)",
            color: "var(--sage)",
            fontSize: 12,
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: 7,
          }}
        >
          <CheckCircle2 size={15} />
          <span>{regAviso}</span>
        </div>
      )}

      {/* Barra de progreso del presupuesto mensual de trabajo + separación de viajes extra */}
      <div
        style={{
          padding: "11px 13px",
          borderRadius: 11,
          background: "var(--paper)",
          border: "1px solid var(--line-soft)",
          marginBottom: 12,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 6,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "var(--ink)" }}>
            <Briefcase size={13} style={{ color: "var(--blue)" }} />
            <span>
              Trabajo: <span className="despensa-mono">{formatMoney(plan.gastadoTrabajo)}</span>{" "}
              <span style={{ color: "var(--ink-soft)", fontWeight: 500 }}>
                / {formatMoney(plan.presupuestoMensual)}
              </span>
            </span>
          </div>
          <div className="despensa-mono" style={{ fontSize: 12, fontWeight: 700, color: plan.presupuestoAgotado ? "var(--sage)" : "var(--ink)" }}>
            {plan.presupuestoAgotado
              ? "Presupuesto agotado (100%)"
              : `Disponible: ${formatMoney(plan.restantePresupuesto)}`}
          </div>
        </div>
        <div style={{ height: 7, borderRadius: 999, background: "var(--line-soft)", overflow: "hidden" }}>
          <div
            style={{
              height: "100%",
              width: `${plan.porcentajeUsado}%`,
              borderRadius: 999,
              background: plan.presupuestoAgotado ? "var(--sage)" : "var(--blue)",
              transition: "width 0.3s ease",
            }}
          />
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            marginTop: 7,
            fontSize: 11,
            color: "var(--ink-soft)",
          }}
        >
          <span>
            {plan.gastadoExtra > 0 ? (
              <>
                <Compass size={11} style={{ display: "inline", verticalAlign: "-1px", marginRight: 4 }} />
                Viajes extra fuera de rutina: <strong className="despensa-mono">{formatMoney(plan.gastadoExtra)}</strong> (no descuenta del presupuesto laboral)
              </>
            ) : (
              "Solo se descuentan cargas marcadas como rutina de trabajo."
            )}
          </span>
          <button
            type="button"
            onClick={() => abrirRegistroCarga("extra")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              background: "transparent",
              border: "none",
              color: "var(--ink-soft)",
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
              padding: 0,
              textDecoration: "underline",
              textUnderlineOffset: 2,
            }}
          >
            + Registrar viaje extra
          </button>
        </div>
      </div>

      {/* Desglose por corte y fecha de pago de la tarjeta de crédito */}
      {plan.tarjeta && plan.resumenPorPagoTarjeta.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
              color: "var(--ink-soft)",
              marginBottom: 6,
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <CreditCard size={12} />
            <span>
              Impacto en {plan.tarjeta.alias || plan.tarjeta.nombre}
              {plan.tarjeta.fechaCorte ? ` (corte día ${plan.tarjeta.fechaCorte})` : ""}
            </span>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
              gap: 8,
            }}
          >
            {plan.resumenPorPagoTarjeta.map((grupo) => (
              <div
                key={grupo.key}
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: `1px solid ${grupo.esSiguienteCorte ? "var(--amber)" : "var(--sage)"}`,
                  background: grupo.esSiguienteCorte ? "var(--amber-bg)" : "var(--sage-bg)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 6,
                    marginBottom: 3,
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: grupo.esSiguienteCorte ? "var(--amber)" : "var(--sage)",
                    }}
                  >
                    {grupo.esSiguienteCorte ? "Pasa al próximo corte" : "Paga en este ciclo"} · {grupo.label}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 6 }}>
                  <span className="despensa-mono" style={{ fontSize: 15.5, fontWeight: 700, color: "var(--ink)" }}>
                    {formatMoney(grupo.totalReal)}
                  </span>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>
                    {grupo.cargas.length} {grupo.cargas.length === 1 ? "carga" : "cargas"} de {plan.semanas.length}
                  </span>
                </div>
                <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 3 }}>
                  {grupo.cargas.map((c) => `Sem.${c.numero} (${formatearDiaMesRD(c.fechaRecomendada)})`).join(" · ")}
                </div>
              </div>
            ))}
          </div>

          {plan.arrastreMesAnterior.length > 0 && (
            <div
              style={{
                marginTop: 6,
                fontSize: 11,
                color: "var(--ink-soft)",
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <ArrowRight size={12} style={{ color: "var(--amber)", flexShrink: 0 }} />
              <span>
                Además, en el pago del{" "}
                <strong style={{ color: "var(--ink)" }}>
                  {plan.resumenPorPagoTarjeta[0]?.label}
                </strong>{" "}
                entra {plan.arrastreMesAnterior.length === 1 ? "1 carga arrastrada" : `${plan.arrastreMesAnterior.length} cargas arrastradas`} del mes anterior (
                {plan.arrastreMesAnterior.map((a) => formatearDiaMesRD(a.fechaRecomendada)).join(", ")} ·{" "}
                {formatMoney(plan.arrastreMesAnterior.reduce((s, a) => s + a.montoPlan, 0))}).
              </span>
            </div>
          )}
        </div>
      )}

      {/* Formulario inline para registrar carga de gasolina */}
      {registrandoSemana && (
        <div
          style={{
            marginBottom: 12,
            padding: "11px 12px",
            borderRadius: 11,
            border: "1px solid var(--blue)",
            background: "var(--paper)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>
              {registrandoSemana === "extra"
                ? "Registrar combustible (Viaje extra)"
                : `Registrar carga · Semana ${registrandoSemana.numero} (${formatearFechaCortaRD(registrandoSemana.fechaRecomendada)})`}
            </span>
            <button
              type="button"
              onClick={() => setRegistrandoSemana(null)}
              style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 2 }}
              aria-label="Cerrar"
            >
              <X size={14} />
            </button>
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            {[
              { id: "trabajo", label: "Trabajo (rutina)", Icon: Briefcase },
              { id: "extra", label: "Viaje extra (fuera de plan)", Icon: Compass },
            ].map(({ id, label, Icon }) => {
              const active = regTipo === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRegTipo(id)}
                  style={{
                    flex: 1,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 5,
                    padding: "6px 8px",
                    borderRadius: 8,
                    fontSize: 11.5,
                    fontWeight: 600,
                    border: `1px solid ${active ? "var(--blue)" : "var(--line)"}`,
                    background: active ? "var(--blue-bg)" : "var(--card)",
                    color: active ? "var(--blue)" : "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  <Icon size={12} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div
            className="despensa-formgrid"
            style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}
          >
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Monto (RD$)</div>
              <input
                type="number"
                step="0.01"
                min="0"
                value={regMonto}
                onChange={(e) => setRegMonto(e.target.value)}
                placeholder="2500"
                style={{
                  width: "100%",
                  padding: "7px 9px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--ink)",
                  fontSize: 13,
                }}
              />
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Fecha</div>
              <input
                type="date"
                value={regFecha}
                onChange={(e) => setRegFecha(e.target.value)}
                style={{
                  width: "100%",
                  padding: "7px 9px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--ink)",
                  fontSize: 13,
                }}
              />
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Tarjeta / Método</div>
              <select
                value={regTarjetaId}
                onChange={(e) => setRegTarjetaId(e.target.value)}
                style={{
                  width: "100%",
                  padding: "7px 9px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--ink)",
                  fontSize: 13,
                }}
              >
                <option value="">Efectivo / sin tarjeta</option>
                {tarjetasCreditoActivas.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.alias || t.nombre}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <input
            type="text"
            value={regNota}
            onChange={(e) => setRegNota(e.target.value)}
            placeholder="Nota (ej. Shell · ruta trabajo)"
            style={{
              width: "100%",
              padding: "7px 9px",
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--card)",
              color: "var(--ink)",
              fontSize: 12.5,
            }}
          />

          {regError && (
            <div style={{ fontSize: 11.5, color: "var(--stamp)" }}>{regError}</div>
          )}

          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              disabled={regGuardando}
              onClick={handleConfirmarCarga}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "7px 14px",
                borderRadius: 8,
                border: "none",
                background: "var(--sage)",
                color: "#ffffff",
                fontSize: 12,
                fontWeight: 600,
                cursor: regGuardando ? "wait" : "pointer",
              }}
            >
              <Check size={13} />
              {regGuardando ? "Registrando…" : "Confirmar carga"}
            </button>
            <button
              type="button"
              onClick={() => setRegistrandoSemana(null)}
              style={{
                padding: "7px 12px",
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--ink-soft)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Calendario semanal de cargas */}
      <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
        {plan.semanas.map((sem) => {
          const esHoy = sem.estado === "hoy";
          const esAtrasada = sem.estado === "atrasada";
          const esCompletada = sem.completada;
          const borderCol = esCompletada
            ? "var(--sage)"
            : esHoy
              ? "var(--blue)"
              : esAtrasada
                ? "var(--amber)"
                : "var(--line-soft)";

          return (
            <div
              key={sem.semanaKey}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
                padding: "10px 12px",
                borderRadius: 10,
                border: `1px solid ${borderCol}`,
                background: esCompletada
                  ? "var(--sage-bg)"
                  : esHoy
                    ? "var(--blue-bg)"
                    : "var(--paper)",
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0, flex: "1 1 200px" }}>
                <div
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 11.5,
                    fontWeight: 700,
                    flexShrink: 0,
                    marginTop: 1,
                    background: esCompletada
                      ? "var(--sage)"
                      : esHoy
                        ? "var(--blue)"
                        : "var(--card)",
                    color: esCompletada || esHoy ? "#ffffff" : "var(--ink-soft)",
                    border: esCompletada || esHoy ? "none" : "1px solid var(--line)",
                  }}
                >
                  {esCompletada ? <Check size={14} strokeWidth={3} /> : `S${sem.numero}`}
                </div>

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
                      {formatearFechaCortaRD(sem.fechaRecomendada)}
                    </span>
                    {esHoy && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "1px 6px",
                          borderRadius: 999,
                          background: "var(--blue)",
                          color: "#ffffff",
                        }}
                      >
                        Toca hoy
                      </span>
                    )}
                    {esAtrasada && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "1px 6px",
                          borderRadius: 999,
                          background: "var(--amber-bg)",
                          color: "var(--amber)",
                        }}
                      >
                        Pendiente
                      </span>
                    )}
                    {sem.movidaPorFeriado && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          padding: "1px 6px",
                          borderRadius: 6,
                          background: "var(--amber-bg)",
                          color: "var(--amber)",
                        }}
                        title={`Originalmente ${formatearFechaCortaRD(sem.fechaBase)} (${sem.motivoFeriado})`}
                      >
                        Feriado RD: {sem.motivoFeriado}
                      </span>
                    )}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      flexWrap: "wrap",
                      marginTop: 3,
                      fontSize: 11,
                      color: "var(--ink-soft)",
                    }}
                  >
                    {sem.fechaPagoStr && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                          fontWeight: 600,
                          color: sem.pasaAlSiguienteCorte ? "var(--amber)" : "var(--ink-soft)",
                        }}
                      >
                        <Calendar size={11} />
                        {sem.pasaAlSiguienteCorte
                          ? `Post-corte → Paga ${sem.periodoPagoLabel}`
                          : `Paga ${sem.periodoPagoLabel}`}
                      </span>
                    )}
                    {esCompletada && sem.movimiento?.date && (
                      <span>· Cargado el {formatearDiaMesRD(sem.movimiento.date)}</span>
                    )}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                <div style={{ textAlign: "right" }}>
                  <div className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>
                    {formatMoney(esCompletada ? sem.montoReal : sem.montoSugerido || sem.montoPlan)}
                  </div>
                  {!esCompletada && sem.montoSugerido > 0 && sem.montoSugerido < sem.montoPlan && (
                    <div style={{ fontSize: 10, color: "var(--ink-soft)" }}>
                      Ajustado al saldo
                    </div>
                  )}
                </div>

                {esCompletada ? (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "5px 9px",
                      borderRadius: 8,
                      background: "var(--card)",
                      border: "1px solid var(--sage)",
                      color: "var(--sage)",
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  >
                    <CheckCircle2 size={12} />
                    Lista
                  </span>
                ) : sem.estado === "presupuesto_agotado" ? (
                  <span
                    style={{
                      padding: "5px 9px",
                      borderRadius: 8,
                      background: "var(--card)",
                      border: "1px solid var(--line)",
                      color: "var(--ink-soft)",
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  >
                    Sin saldo
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => abrirRegistroCarga(sem)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "none",
                      background: esHoy ? "var(--blue)" : "var(--ink)",
                      color: esHoy ? "#ffffff" : "var(--paper)",
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <Plus size={12} />
                    <span>Registrar</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
