import { CAMPOS_TARJETA_MONEDA, esFechaReal, fechaCorteParaRegistrar, numeroTarjeta } from "./tarjetaBalance";
import { fechaStrEnZona } from "./quincenaConfig";

// Campos del formulario de Tarjetas para el balance a la fecha y el balance al
// corte. Cada moneda tiene los suyos.
export const CAMPOS_FORM_BALANCE = {
  RD: { saldo: "saldoActual", fecha: "fechaBalance", corte: "balanceAlCorte", fechaCorte: "fechaBalanceCorte", vencimiento: "vencimientoBalanceCorte" },
  USD: { saldo: "saldoActualUSD", fecha: "fechaBalanceUSD", corte: "balanceAlCorteUSD", fechaCorte: "fechaBalanceCorteUSD", vencimiento: "vencimientoBalanceCorteUSD" },
};

export const numeroForm = (v) => numeroTarjeta(typeof v === "string" ? v.trim() : v);

export function balanceAForm(t) {
  const form = { proximaFechaCorte: t?.proximaFechaCorte || "", proximoVencimientoPago: t?.proximoVencimientoPago || "" };
  for (const [moneda, f] of Object.entries(CAMPOS_FORM_BALANCE)) {
    form[f.fecha] = t?.[CAMPOS_TARJETA_MONEDA[moneda].registrado]?.fecha || "";
    form[f.corte] = t?.[f.corte] != null ? String(t[f.corte]) : "";
    form[f.fechaCorte] = t?.[f.fechaCorte] || "";
    form[f.vencimiento] = t?.[f.vencimiento] || "";
  }
  return form;
}

// Al escribir un balance, propone su fecha: hoy para el balance a la fecha y la
// del último corte para el balance al corte.
export function cambioDeBalance(form, moneda, campo, valor) {
  const f = CAMPOS_FORM_BALANCE[moneda];
  const hoy = fechaStrEnZona(new Date());
  if (campo === "saldo") return { ...form, [f.saldo]: valor, [f.fecha]: hoy };
  const fecha = fechaCorteParaRegistrar(
    { ...form, fechaCorte: Number(form.fechaCorte), [f.fechaCorte]: form[f.fechaCorte] || null },
    moneda,
    hoy
  );
  return {
    ...form,
    [f.corte]: valor,
    [f.fechaCorte]: fecha || "",
    [f.vencimiento]: fecha === form[f.fechaCorte] ? form[f.vencimiento] : "",
  };
}

// Campos a guardar. Solo crea un balance registrado si cambió el monto o su
// fecha; lanza un error con el motivo si algún dato no es válido.
export function balanceDesdeForm(form, original, registradoPor) {
  const hoy = fechaStrEnZona(new Date());
  const fechaOpcional = (v, etiqueta) => {
    if (!v) return null;
    if (!esFechaReal(v)) throw new Error(`La ${etiqueta} no es válida.`);
    return v;
  };
  const patch = {
    proximaFechaCorte: fechaOpcional(form.proximaFechaCorte, "próxima fecha de corte"),
    proximoVencimientoPago: fechaOpcional(form.proximoVencimientoPago, "fecha del próximo vencimiento"),
  };
  for (const [moneda, f] of Object.entries(CAMPOS_FORM_BALANCE)) {
    const c = CAMPOS_TARJETA_MONEDA[moneda];
    const activa = moneda === "RD" || form.tieneMonedaSecundaria;
    const saldo = activa ? numeroForm(form[f.saldo]) : null;
    const corte = activa ? numeroForm(form[f.corte]) : null;
    if (saldo < 0 || corte < 0) throw new Error("Los balances no pueden ser negativos.");

    const saldoPrevio = numeroTarjeta(original?.[f.saldo]);
    const fechaPrevia = original?.[c.registrado]?.fecha || "";
    if (saldo === null) {
      patch[f.saldo] = null;
      patch[c.registrado] = null;
    } else if (saldoPrevio === null || Math.abs(saldo - saldoPrevio) >= 0.01 || (form[f.fecha] || "") !== fechaPrevia) {
      const fecha = fechaOpcional(form[f.fecha], "fecha del balance") || hoy;
      if (fecha > hoy) throw new Error("La fecha del balance no puede ser futura.");
      patch[f.saldo] = saldo;
      patch[c.registrado] = {
        monto: saldo,
        fecha,
        origen: "registrado",
        registradoPor: registradoPor || null,
        registradoDesde: "app",
        registradoEn: new Date().toISOString(),
      };
    }

    const fechaCorte = corte === null ? null : fechaOpcional(form[f.fechaCorte], "fecha del corte");
    const vencimiento = corte === null ? null : fechaOpcional(form[f.vencimiento], "fecha de vencimiento del corte");
    // Un corte guardado antes de existir la fecha no impide editar lo demás.
    const corteSinCambio = corte === numeroTarjeta(original?.[f.corte]) && !original?.[f.fechaCorte];
    if (corte !== null && !fechaCorte && !corteSinCambio) throw new Error("Indica la fecha del corte al que corresponde el balance al corte.");
    if (fechaCorte > hoy) throw new Error("La fecha del corte no puede ser futura.");
    if (vencimiento && vencimiento < fechaCorte) throw new Error("El vencimiento no puede ser anterior al corte.");
    patch[f.corte] = corte;
    patch[f.fechaCorte] = fechaCorte;
    patch[f.vencimiento] = vencimiento;
  }
  return patch;
}
