export function normBankLinkText(v) {
  return String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function onlyDigits(v) {
  return String(v || "").replace(/\D/g, "");
}

export function extractLast4FromText(text) {
  const s = String(text || "").trim();
  if (!s) return "";
  const match =
    s.match(/(?:\*|•+|·+|xxxx|terminada en|term\.?)\s*(\d{4})\b/i) ||
    s.match(/\b(\d{4})\b/) ||
    s.match(/(\d{4})(?:\D*$)/);
  return match ? match[1] : "";
}

export function getBankItemUltimo4(item) {
  const raw = String(item?.ultimo4 || "").trim();
  if (/^\d{4}$/.test(raw)) return raw;
  return extractLast4FromText(item?.nombre) || extractLast4FromText(item?.id);
}

export function isBancoPopularEntity(text) {
  const n = normBankLinkText(text);
  return n.includes("popular") && !n.includes("asociacion") && !n.includes("apap");
}

export function extractLoanCodeFromText(text) {
  const s = String(text || "").trim();
  if (!s) return "";
  const match = s.match(/\b(PT)\s*-?\s*(\d{1,4})\b/i);
  if (!match) return "";
  const num = match[2].length === 1 ? `0${match[2]}` : match[2];
  return `PT${num}`;
}

export function findMatchingTarjetaForBankItem(item, tarjetas = []) {
  if (!item || item.tipo !== "tarjeta" || !Array.isArray(tarjetas) || tarjetas.length === 0) {
    return null;
  }

  const u4 = getBankItemUltimo4(item);
  if (u4) {
    const matchesU4 = tarjetas.filter((t) => String(t.ultimos4 || "").trim() === u4);
    if (matchesU4.length === 1) return matchesU4[0];
    if (matchesU4.length > 1) {
      const popMatch = matchesU4.find((t) => isBancoPopularEntity(t.entidadName || t.nombre));
      return popMatch || matchesU4[0];
    }
  }

  const itemNorm = normBankLinkText(item.nombre);
  if (!itemNorm) return null;
  const nameMatches = tarjetas.filter((t) => {
    const tNorm = normBankLinkText(t.nombre);
    return tNorm && (itemNorm.includes(tNorm) || tNorm.includes(itemNorm));
  });
  if (nameMatches.length === 1) return nameMatches[0];
  if (nameMatches.length > 1) {
    return nameMatches.find((t) => isBancoPopularEntity(t.entidadName || t.nombre)) || nameMatches[0];
  }
  return null;
}

export function findBankItemsForTarjeta(tarjeta, bankItems = []) {
  if (!tarjeta || !Array.isArray(bankItems) || bankItems.length === 0) return [];
  const tU4 = String(tarjeta.ultimos4 || "").trim();
  const tNorm = normBankLinkText(tarjeta.nombre);

  return bankItems.filter((item) => {
    if (item?.tipo !== "tarjeta") return false;
    const itemU4 = getBankItemUltimo4(item);
    if (tU4 && itemU4) {
      return tU4 === itemU4;
    }
    const itemNorm = normBankLinkText(item?.nombre);
    return Boolean(tNorm && itemNorm && (itemNorm.includes(tNorm) || tNorm.includes(itemNorm)));
  });
}

function normalizeLoanCode(val) {
  return String(val || "")
    .toUpperCase()
    .replace(/[\s-]+/g, "")
    .trim();
}

export function findMatchingPrestamoForBankItem(item, prestamos = []) {
  if (!item || item.tipo !== "prestamo" || !Array.isArray(prestamos) || prestamos.length === 0) {
    return null;
  }

  const code =
    extractLoanCodeFromText(item.nombre) ||
    extractLoanCodeFromText(item.id);
  if (code) {
    const codeNorm = normalizeLoanCode(code);
    const codeMatches = prestamos.filter((p) => normalizeLoanCode(p.numero) === codeNorm);
    if (codeMatches.length === 1) return codeMatches[0];
    if (codeMatches.length > 1) {
      return codeMatches.find((p) => isBancoPopularEntity(p.entidadName || p.acreedor)) || codeMatches[0];
    }
  }

  const u4 = getBankItemUltimo4(item);
  if (u4) {
    const matchesU4 = prestamos.filter((p) => {
      const dNum = onlyDigits(p.numero);
      const dDest = onlyDigits(p.cuentaDestinoNumero);
      const dId = onlyDigits(item.id);
      return (
        (dNum && dNum.endsWith(u4)) ||
        (dDest && dDest.endsWith(u4)) ||
        (dId && dNum && dId.includes(dNum))
      );
    });
    if (matchesU4.length === 1) return matchesU4[0];
    if (matchesU4.length > 1) {
      return matchesU4.find((p) => isBancoPopularEntity(p.entidadName || p.acreedor)) || matchesU4[0];
    }
  }

  const itemNorm = normBankLinkText(item.nombre);
  const itemIdNorm = normBankLinkText(item.id);
  if (itemNorm || itemIdNorm) {
    const exactOrSubMatches = prestamos.filter((p) => {
      const numNorm = normBankLinkText(p.numero);
      const conceptoNorm = normBankLinkText(p.concepto);
      if (numNorm && (itemNorm.includes(numNorm) || itemIdNorm.includes(numNorm))) return true;
      if (conceptoNorm && conceptoNorm.length >= 3 && itemNorm.includes(conceptoNorm)) return true;
      return false;
    });
    if (exactOrSubMatches.length === 1) return exactOrSubMatches[0];
    if (exactOrSubMatches.length > 1) {
      return (
        exactOrSubMatches.find((p) => isBancoPopularEntity(p.entidadName || p.acreedor)) ||
        exactOrSubMatches[0]
      );
    }
  }

  // Fallback seguro: si el ítem no especifica código distinto ni dígitos conflictivos,
  // y hay un único préstamo activo de Banco Popular (ej. PT02), enlazarlo automáticamente.
  if (!code && !u4) {
    const activosPopular = prestamos.filter(
      (p) => p && p.estado !== "Pagado" && isBancoPopularEntity(p.entidadName || p.acreedor)
    );
    if (activosPopular.length === 1) return activosPopular[0];
  }

  return null;
}

export function findBankItemsForPrestamo(prestamo, bankItems = [], allPrestamos = null) {
  if (!prestamo || !Array.isArray(bankItems) || bankItems.length === 0) return [];
  const listaPrestamos = Array.isArray(allPrestamos) && allPrestamos.length > 0 ? allPrestamos : [prestamo];

  return bankItems.filter((item) => {
    if (item?.tipo !== "prestamo") return false;
    const matched = findMatchingPrestamoForBankItem(item, listaPrestamos);
    return Boolean(matched && matched.id === prestamo.id);
  });
}

export function findMatchingCuentaForBankItem(item, cuentas = []) {
  if (!item || item.tipo !== "cuenta" || !Array.isArray(cuentas) || cuentas.length === 0) {
    return null;
  }

  const u4 = getBankItemUltimo4(item);
  if (u4) {
    const matchesU4 = cuentas.filter((c) => {
      const dNum = onlyDigits(c.numeroCuenta);
      const dName = onlyDigits(c.nombre);
      return (dNum && dNum.endsWith(u4)) || (dName && dName.endsWith(u4));
    });
    if (matchesU4.length === 1) return matchesU4[0];
    if (matchesU4.length > 1) {
      return matchesU4.find((c) => isBancoPopularEntity(c.entidadName || c.nombre)) || matchesU4[0];
    }
  }

  const itemNorm = normBankLinkText(item.nombre);
  if (!itemNorm) return null;
  const nameMatches = cuentas.filter((c) => {
    const cNorm = normBankLinkText(c.nombre);
    const numNorm = normBankLinkText(c.numeroCuenta);
    return (
      (cNorm && (itemNorm.includes(cNorm) || cNorm.includes(itemNorm))) ||
      (numNorm && numNorm.length >= 4 && itemNorm.includes(numNorm))
    );
  });
  if (nameMatches.length === 1) return nameMatches[0];
  if (nameMatches.length > 1) {
    return nameMatches.find((c) => isBancoPopularEntity(c.entidadName || c.nombre)) || nameMatches[0];
  }
  return null;
}

export function findBankItemsForCuenta(cuenta, bankItems = [], allCuentas = null) {
  if (!cuenta || !Array.isArray(bankItems) || bankItems.length === 0) return [];
  const listaCuentas = Array.isArray(allCuentas) && allCuentas.length > 0 ? allCuentas : [cuenta];

  return bankItems.filter((item) => {
    if (item?.tipo !== "cuenta") return false;
    const matched = findMatchingCuentaForBankItem(item, listaCuentas);
    return Boolean(matched && matched.id === cuenta.id);
  });
}
