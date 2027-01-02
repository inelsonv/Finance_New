import { CAMPOS_FORM_BALANCE, cambioDeBalance } from "../lib/tarjetaFormulario";

const estiloInput = {
  width: "100%",
  boxSizing: "border-box",
  padding: "8px 10px",
  border: "1px solid var(--line)",
  borderRadius: 8,
  fontSize: 13,
  background: "var(--card)",
  color: "var(--ink)",
};

function CampoTexto({ label, ...props }) {
  return (
    <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", minWidth: 0 }}>
      {label}
      <input className="despensa-mono" {...props} style={{ ...estiloInput, marginTop: 3 }} />
    </label>
  );
}

// Balance a la fecha y balance al corte de una moneda (pesos o dólares).
export function CamposBalanceMoneda({ form, setForm, moneda }) {
  const f = CAMPOS_FORM_BALANCE[moneda];
  const simbolo = moneda === "USD" ? "US$" : "RD$";
  const set = (campo) => (e) => setForm({ ...form, [campo]: e.target.value });
  const num = { type: "number", step: "0.01", min: "0" };
  return (
    <div style={{ marginBottom: 8 }}>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
        <CampoTexto
          label={`Balance a la fecha (${simbolo})`}
          {...num}
          value={form[f.saldo]}
          onChange={(e) => setForm(cambioDeBalance(form, moneda, "saldo", e.target.value))}
        />
        <CampoTexto label="Fecha del balance" type="date" value={form[f.fecha]} onChange={set(f.fecha)} />
      </div>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <CampoTexto
          label={`Balance al corte (${simbolo})`}
          {...num}
          value={form[f.corte]}
          onChange={(e) => setForm(cambioDeBalance(form, moneda, "corte", e.target.value))}
        />
        <CampoTexto label="Fecha del corte" type="date" value={form[f.fechaCorte]} onChange={set(f.fechaCorte)} />
        <CampoTexto label="Vence (vacío: se calcula)" type="date" value={form[f.vencimiento]} onChange={set(f.vencimiento)} />
      </div>
    </div>
  );
}

export function CamposProximasFechas({ form, setForm }) {
  const set = (campo) => (e) => setForm({ ...form, [campo]: e.target.value });
  return (
    <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
      <CampoTexto label="Próximo corte (opcional)" type="date" value={form.proximaFechaCorte} onChange={set("proximaFechaCorte")} />
      <CampoTexto label="Próximo vencimiento (opcional)" type="date" value={form.proximoVencimientoPago} onChange={set("proximoVencimientoPago")} />
    </div>
  );
}
