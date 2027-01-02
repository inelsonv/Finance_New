// Gastos presupuestados que se van a pagar (o ya se pagaron) con tarjeta de
// crédito. No salen del ingreso de la quincena en que se consumen: se pagan
// después, en la línea de la tarjeta. Por eso se muestran, pero no suman a los
// totales que se comparan con el ingreso.
// Réplica de src/lib/gastoConTarjeta.js

function esMetodoTarjetaCredito(metodo) {
  const m = String(metodo || "").trim().toLowerCase();
  return m.includes("tarjeta") && m.includes("cr");
}

// `metodoGuardado` es el elegido en el checklist de esa quincena; si no hay,
// vale el método por defecto de la categoría o del contrato. Los pagos de
// tarjeta y las cuotas de préstamo siempre cuentan contra el ingreso.
function esGastoConTarjeta(item, metodoGuardado) {
  if (!item || item.esTarjeta || item.esPrestamo) return false;
  return esMetodoTarjetaCredito(metodoGuardado || item.metodoDefault);
}

module.exports = { esMetodoTarjetaCredito, esGastoConTarjeta };
