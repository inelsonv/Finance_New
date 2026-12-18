import React, { useMemo } from "react";
import { Vault, PiggyBank, LineChart, Briefcase, ArrowRight, Landmark } from "lucide-react";
import { calcularSaldosCuentas } from "../lib/cuentasSaldo";
import AumentoPctInline from "./AumentoPctInline.jsx";
import { AppTooltip } from "./AppTooltip.jsx";

const FRECUENCIA_FACTOR = { Semanal: 52 / 12, Quincenal: 2, Mensual: 1, Anual: 1 / 12, Único: 0 };

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function Finanzas({ cuentas, metasAhorro, fuentesIngreso, movimientos, prestamos = [], onNavigate }) {
  const saldoPorCuenta = useMemo(() => {
    const desgloses = calcularSaldosCuentas(cuentas, movimientos, prestamos);
    const map = {};
    for (const c of cuentas || []) {
      map[c.id] = desgloses[c.id]?.saldoDisponible || 0;
    }
    return map;
  }, [cuentas, movimientos, prestamos]);

  const totalesPorTipo = useMemo(() => {
    const map = { Ahorro: 0, Corriente: 0, Inversión: 0, Corretaje: 0 };
    for (const c of cuentas || []) {
      if (map[c.tipo] == null) map[c.tipo] = 0;
      map[c.tipo] += saldoPorCuenta[c.id] || 0;
    }
    return map;
  }, [cuentas, saldoPorCuenta]);

  const ingresoMensual = useMemo(() => {
    let total = 0;
    for (const f of fuentesIngreso || []) {
      if (f.estado !== "Activo" || f.montoEsperado == null) continue;
      total += f.montoEsperado * (FRECUENCIA_FACTOR[f.frecuencia] ?? 1);
    }
    return total;
  }, [fuentesIngreso]);

  const metasActivas = (metasAhorro || []).filter((m) => m.estado === "Activa");

  const totalGeneral = Object.values(totalesPorTipo).reduce((s, v) => s + v, 0);

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 16 }}>
        <SummaryCard
          label="Total en cuentas"
          value={formatMoney(totalGeneral)}
          mono
          color="var(--sage)"
          tooltip="Suma del saldo disponible actual de todas tus cuentas registradas (Ahorro, Corriente, Inversión y Corretaje)."
          tooltipFormula="Saldo = Saldo inicial + Ingresos − Egresos"
        />
        <SummaryCard
          label="Ingreso mensual"
          value={formatMoney(ingresoMensual)}
          mono
          tooltip="Ingreso mensual bruto estimado según tus fuentes de ingreso activas y su frecuencia."
        />
        <SummaryCard
          label="Metas de ahorro activas"
          value={metasActivas.length}
          color="var(--sage)"
          tooltip="Cantidad de objetivos de ahorro que actualmente están en curso."
        />
        <SummaryCard
          label="Cuentas registradas"
          value={(cuentas || []).length}
          tooltip="Total de cuentas bancarias, de ahorro, inversión o corretaje dadas de alta."
        />
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        <NavButton onClick={() => onNavigate("cuentas")} icon={Vault} label="Ir a Cuentas" />
        <NavButton onClick={() => onNavigate("ahorro")} icon={PiggyBank} label="Ir a Ahorro" />
        <NavButton onClick={() => onNavigate("inversion")} icon={LineChart} label="Ir a Inversión" />
        <NavButton onClick={() => onNavigate("ingresos")} icon={Briefcase} label="Ir a Ingresos" />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10, marginBottom: 20 }}>
        {Object.entries(totalesPorTipo)
          .filter(([tipo]) => (cuentas || []).some((c) => c.tipo === tipo))
          .map(([tipo, monto]) => (
            <AppTooltip
              key={tipo}
              as="div"
              fullWidth
              title={`Cuentas de ${tipo}`}
              content={`Capital total acumulado sumado entre todas tus cuentas de tipo ${tipo}.`}
              placement="top"
            >
              <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", cursor: "help" }}>
                <div className="despensa-concept-hint" style={{ fontSize: 11, color: "var(--ink-soft)", display: "inline-block" }}>{tipo}</div>
                <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 600 }}>{formatMoney(monto)}</div>
              </div>
            </AppTooltip>
          ))}
      </div>

      <div>
        <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 8 }}>
          Tus cuentas
        </div>
        {(cuentas || []).length === 0 ? (
          <div style={{ textAlign: "center", padding: "2rem 1rem", color: "var(--ink-soft)", fontSize: 13, background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10 }}>
            <Landmark size={22} style={{ marginBottom: 8, opacity: 0.6 }} />
            <div>Todavía no has registrado ninguna cuenta.</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {cuentas.map((c) => (
              <button
                key={c.id}
                onClick={() => onNavigate("cuentas")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                  borderRadius: 10,
                  padding: "9px 12px",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <span style={{ fontSize: 12.5, minWidth: 0 }}>{c.nombre} <span style={{ color: "var(--ink-soft)" }}>· {c.tipo} · {c.entidadName}</span></span>
                <span className="despensa-mono" style={{ fontSize: 13, fontWeight: 600, flexShrink: 0 }}>
                  {formatMoney(saldoPorCuenta[c.id] || 0)}
                  <AumentoPctInline
                    actual={saldoPorCuenta[c.id] || 0}
                    anterior={c.balanceAnterior}
                    prefijo="$"
                    color="var(--sage)"
                  />
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SummaryCard({ label, value, mono, color, tooltip, tooltipFormula }) {
  const card = (
    <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", cursor: tooltip ? "help" : "default" }}>
      <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 2 }}>
        <span className={tooltip ? "despensa-concept-hint" : undefined}>{label}</span>
      </div>
      <div className={mono ? "despensa-mono" : "despensa-tab-font"} style={{ fontSize: 16, fontWeight: 600, color: color || "var(--ink)" }}>
        {value}
      </div>
    </div>
  );
  if (!tooltip) return card;
  return (
    <AppTooltip as="div" fullWidth title={label} content={tooltip} formula={tooltipFormula} placement="top">
      {card}
    </AppTooltip>
  );
}

function NavButton({ onClick, icon: Icon, label }) {
  return (
    <button
      onClick={onClick}
      style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", fontSize: 12.5, fontWeight: 500, background: "var(--card)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer" }}
    >
      <Icon size={14} /> {label} <ArrowRight size={12} />
    </button>
  );
}
