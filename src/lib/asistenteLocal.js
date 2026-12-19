// Respuestas deterministas locales para el Asistente Financiero cuando
// la app se abre en un hosting estático (sin backend /api) y la Cloud Function
// de respaldo no está disponible. Solo usa cifras reales de `resumen`.

function rd(n) {
  const v = Number(n) || 0;
  return `RD$ ${v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function rd0(n) {
  const v = Math.round(Number(n) || 0);
  return `RD$ ${v.toLocaleString("es")}`;
}

function norm(txt) {
  return String(txt || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

const NOTA_LOCAL = "\n\n_Respuesta en modo local con tus datos reales (el servidor de IA no está disponible en este hosting)._";

export function responderAsistenteLocal(pregunta, resumen = {}) {
  const q = norm(pregunta);
  const prestamosActivos = Array.isArray(resumen.prestamosActivos)
    ? resumen.prestamosActivos
    : Array.isArray(resumen.deudasPrestamos)
      ? resumen.deudasPrestamos
      : [];
  const todosLosPrestamos = Array.isArray(resumen.todosLosPrestamos) ? resumen.todosLosPrestamos : prestamosActivos;
  const tarjetas = Array.isArray(resumen.tarjetasCredito) ? resumen.tarjetasCredito : [];
  const cuentas = Array.isArray(resumen.cuentasBancarias) ? resumen.cuentasBancarias : [];
  const quincena = resumen.quincenaActual || null;
  const estrategia = resumen.estrategiaDeudas || {};
  const gastosMesMap = resumen.gastosPorCategoriaEsteMes || {};
  const ordenAbierta = resumen.ordenDeCompraAbierta || null;
  const otros = resumen.otrosDatosFinancieros || {};

  // 1. Consulta por código de préstamo específico (ej. PT01, PT02...)
  const matchPT = q.match(/\bpt\s*0?(\d+)\b/i);
  if (matchPT) {
    const buscadoNum = parseInt(matchPT[1], 10);
    const p = todosLosPrestamos.find((x) => {
      const m = String(x.numero || x.codigo || "").match(/pt\s*0?(\d+)/i);
      return m && parseInt(m[1], 10) === buscadoNum;
    });
    if (p) {
      const lineas = [
        `**Préstamo ${p.numero || p.codigo} — ${p.entidad}** (${p.estado})`,
        `- Aprobado: **${rd(p.montoAprobadoNumero ?? p.montoAprobado)}**`,
        `- Pagado: **${rd(p.totalPagadoNumero ?? p.totalPagado)}**`,
        `- Saldo pendiente: **${rd(p.saldoPendienteNumero ?? p.saldoPendiente)}**`,
        `- Cuota mensual: **${rd(p.cuotaMensualNumero ?? p.cuotaMensual)}**${p.tasaInteres ? ` · Tasa: ${p.tasaInteres}` : ""}`,
      ];
      return { respuesta: lineas.join("\n") + NOTA_LOCAL, tipoAccion: "ninguna", modoLocal: true };
    }
    return {
      respuesta: `No encontré un préstamo con el código **PT${String(buscadoNum).padStart(2, "0")}** en tus datos actuales.${NOTA_LOCAL}`,
      tipoAccion: "ninguna",
      modoLocal: true,
    };
  }

  // 2. Saludos / ayuda
  if (/^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|saludos|ayuda|que puedes hacer)\b/.test(q) && q.length < 40) {
    const totalDeuda = estrategia.totalDeudaPendiente ?? prestamosActivos.reduce((a, p) => a + (Number(p.saldoPendienteNumero ?? p.saldoPendiente) || 0), 0);
    return {
      respuesta:
        `¡Hola! En este hosting estoy en **modo local**, pero puedo responder al instante con tus datos reales:\n` +
        `- Préstamos y deudas (ej. *"cuánto debo en préstamos"*, *"PT01"*)\n` +
        `- Tarjetas de crédito (ej. *"resumen de tarjetas"*)\n` +
        `- Cuentas bancarias, gastos del mes y quincena actual\n` +
        `- Estrategia bola de nieve o avalancha\n\n` +
        `Deuda total activa: **${rd0(totalDeuda)}** · Gastado este mes: **${rd0(resumen.totalGastadoEsteMes)}**.` +
        NOTA_LOCAL,
      tipoAccion: "ninguna",
      modoLocal: true,
    };
  }

  // 3. Estrategia de deudas (bola de nieve / avalancha)
  if (q.includes("bola de nieve") || q.includes("avalancha") || q.includes("estrategia") || q.includes("priorizar deuda") || q.includes("que pago primero")) {
    const bn = estrategia.siguienteBolaDeNieve;
    const av = estrategia.siguienteAvalancha;
    const partes = [
      `**Resumen de estrategia de deudas:**`,
      `- Total pendiente: **${rd0(estrategia.totalDeudaPendiente)}** (${estrategia.cantidadDeudasActivas || prestamosActivos.length} deudas activas)`,
      `- Cuotas / mínimos mensuales: **${rd0(estrategia.totalCuotasMensuales)}**`,
    ];
    if (bn) partes.push(`- **Bola de nieve** (menor saldo primero): **${bn.nombre}** (${rd0(bn.saldo)})`);
    if (av) partes.push(`- **Avalancha** (mayor tasa primero): **${av.nombre}** (${rd0(av.saldo)}${av.tasa ? `, ${av.tasa}%` : ""})`);
    return { respuesta: partes.join("\n") + NOTA_LOCAL, tipoAccion: "ninguna", modoLocal: true };
  }

  // 4. Préstamos / deuda general
  if (q.includes("prestamo") || q.includes("deuda") || q.includes("cuanto debo") || q.includes("cuota")) {
    if (prestamosActivos.length === 0) {
      return { respuesta: `No tienes préstamos activos con saldo pendiente en este momento.${NOTA_LOCAL}`, tipoAccion: "ninguna", modoLocal: true };
    }
    const totalSaldo = prestamosActivos.reduce((s, p) => s + (Number(p.saldoPendienteNumero ?? p.saldoPendiente) || 0), 0);
    const totalCuota = prestamosActivos.reduce((s, p) => s + (Number(p.cuotaMensualNumero ?? p.cuotaMensual) || 0), 0);
    const lista = prestamosActivos
      .slice(0, 8)
      .map(
        (p) =>
          `- **${p.numero || p.codigo || "Préstamo"} · ${p.entidad}**: pendiente **${rd0(p.saldoPendienteNumero ?? p.saldoPendiente)}** · cuota **${rd0(p.cuotaMensualNumero ?? p.cuotaMensual)}**`
      );
    return {
      respuesta:
        `Tienes **${prestamosActivos.length} préstamos activos** por un total pendiente de **${rd0(totalSaldo)}** (cuotas mensuales: **${rd0(totalCuota)}**):\n` +
        lista.join("\n") +
        (prestamosActivos.length > 8 ? `\n_...y ${prestamosActivos.length - 8} más._` : "") +
        NOTA_LOCAL,
      tipoAccion: "ninguna",
      modoLocal: true,
    };
  }

  // 5. Tarjetas de crédito
  if (q.includes("tarjeta") || q.includes("sobregiro") || q.includes("corte") || q.includes("pago minimo") || q.includes("limite")) {
    if (tarjetas.length === 0) {
      return { respuesta: `No hay tarjetas activas registradas en tu resumen.${NOTA_LOCAL}`, tipoAccion: "ninguna", modoLocal: true };
    }
    const totalRD = tarjetas.reduce((s, t) => s + (Number(t.saldoActualRD) || 0), 0);
    const totalUSD = tarjetas.reduce((s, t) => s + (Number(t.saldoActualUSD) || 0), 0);
    const lineas = tarjetas.slice(0, 8).map((t) => {
      const idTxt = t.ultimos4 ? `····${t.ultimos4}` : "";
      const usdTxt = Number(t.saldoActualUSD) > 0 ? ` · US$ ${Number(t.saldoActualUSD).toLocaleString("es", { minimumFractionDigits: 2 })}` : "";
      const sobreTxt = Number(t.sobregiroRD) > 0 ? ` (sobregiro ${rd0(t.sobregiroRD)})` : "";
      return `- **${t.nombre} ${idTxt}**: ${rd0(t.saldoActualRD)}${usdTxt}${sobreTxt} · mín. ${rd0(t.pagoMinimoRD)}`;
    });
    return {
      respuesta:
        `Tienes **${tarjetas.length} tarjetas activas** (saldo total: **${rd0(totalRD)}**${totalUSD > 0 ? ` · US$ ${totalUSD.toLocaleString("es", { minimumFractionDigits: 2 })}` : ""}):\n` +
        lineas.join("\n") +
        NOTA_LOCAL,
      tipoAccion: "ninguna",
      modoLocal: true,
    };
  }

  // 6. Cuentas bancarias / saldo
  if (q.includes("cuenta") || q.includes("banco") || q.includes("saldo") || q.includes("balance") || q.includes("disponible") || q.includes("efectivo")) {
    if (cuentas.length === 0) {
      return { respuesta: `No tienes cuentas bancarias registradas en el resumen actual.${NOTA_LOCAL}`, tipoAccion: "ninguna", modoLocal: true };
    }
    const total = cuentas.reduce((s, c) => s + (Number(c.saldo) || 0), 0);
    const lineas = cuentas.map((c) => `- **${c.nombre}**: **${rd0(c.saldo)}**`);
    return {
      respuesta: `Balance total en tus **${cuentas.length} cuentas**: **${rd0(total)}**\n${lineas.join("\n")}${NOTA_LOCAL}`,
      tipoAccion: "ninguna",
      modoLocal: true,
    };
  }

  // 7. Quincena / presupuesto / gastos / ingresos
  if (q.includes("quincena") || q.includes("presupuesto") || q.includes("gasto") || q.includes("gaste") || q.includes("ingreso") || q.includes("mes") || q.includes("ahorro")) {
    const ingMes = Number(resumen.totalIngresoEsteMes) || 0;
    const gasMes = Number(resumen.totalGastadoEsteMes) || 0;
    const diffMes = ingMes - gasMes;
    const topCats = Object.entries(gastosMesMap)
      .sort((a, b) => (Number(b[1]) || 0) - (Number(a[1]) || 0))
      .slice(0, 5)
      .map(([cat, monto]) => `- ${cat}: **${rd0(monto)}**`);

    const partes = [
      `**Resumen del mes (${resumen.mesActual || "actual"}):**`,
      `- Ingresos: **${rd0(ingMes)}** · Gastos/pagos: **${rd0(gasMes)}** · Neto: **${rd0(diffMes)}**`,
    ];
    if (quincena) {
      partes.push(
        `- Quincena actual (${quincena.fechaInicio} a ${quincena.fechaFin}): presupuestado **${rd0(quincena.montoPresupuestado)}**, gastado **${rd0(quincena.montoGastado)}**, disponible **${rd0(quincena.presupuestoSinConsumir)}**`
      );
    }
    if (topCats.length > 0) {
      partes.push(`\n**Mayores gastos del mes:**\n${topCats.join("\n")}`);
    }
    return { respuesta: partes.join("\n") + NOTA_LOCAL, tipoAccion: "ninguna", modoLocal: true };
  }

  // 8. Orden de compra abierta
  if (q.includes("orden") || q.includes("compra") || q.includes("catalogo") || q.includes("supermercado")) {
    if (!ordenAbierta) {
      return {
        respuesta: `No tienes ninguna orden de compra en borrador abierta ahora mismo. Hay **${resumen.totalProductosEnCatalogo || 0}** productos en tu catálogo.${NOTA_LOCAL}`,
        tipoAccion: "ninguna",
        modoLocal: true,
      };
    }
    return {
      respuesta:
        `**Orden abierta (${ordenAbierta.folio})** · Proveedor: ${ordenAbierta.proveedor}\n` +
        `- Artículos: **${ordenAbierta.cantidadItems}** · Total aproximado: **${rd0(ordenAbierta.totalAproximado)}**` +
        NOTA_LOCAL,
      tipoAccion: "ninguna",
      modoLocal: true,
    };
  }

  // 9. Metas / membresías / contratos / seguros / puntos
  if (q.includes("meta") || q.includes("membresia") || q.includes("contrato") || q.includes("seguro") || q.includes("punto") || q.includes("activo")) {
    const metas = otros.metasAhorro || [];
    const mems = otros.membresiasActivas || [];
    const segs = otros.segurosActivos || [];
    const conts = otros.contratosActivos || [];
    return {
      respuesta:
        `**Otros datos de tu cuenta:**\n` +
        `- Metas de ahorro activas: **${metas.length}**\n` +
        `- Membresías activas: **${mems.length}** · Contratos: **${conts.length}** · Seguros: **${segs.length}**\n` +
        `- Puntos acumulados: **${resumen.puntosAcumulados || 0}**` +
        NOTA_LOCAL,
      tipoAccion: "ninguna",
      modoLocal: true,
    };
  }

  // 10. Resumen general como respaldo ante cualquier pregunta abierta
  const balanceCuentas = cuentas.reduce((s, c) => s + (Number(c.saldo) || 0), 0);
  const totalDeuda = estrategia.totalDeudaPendiente ?? prestamosActivos.reduce((s, p) => s + (Number(p.saldoPendienteNumero ?? p.saldoPendiente) || 0), 0);
  return {
    respuesta:
      `En este hosting el servidor de IA no está disponible, pero aquí tienes tu **estado financiero actual**:\n` +
      `- Cuentas (${cuentas.length}): **${rd0(balanceCuentas)}**\n` +
      `- Mes ${resumen.mesActual || ""}: ingresos **${rd0(resumen.totalIngresoEsteMes)}** · gastos **${rd0(resumen.totalGastadoEsteMes)}**\n` +
      `- Deuda total activa: **${rd0(totalDeuda)}** (${prestamosActivos.length} préstamos · ${tarjetas.length} tarjetas)` +
      (quincena ? `\n- Quincena disponible: **${rd0(quincena.presupuestoSinConsumir)}**` : "") +
      `\n\nPuedes preguntarme por **préstamos**, un código (ej. **PT01**), **tarjetas**, **cuentas**, **gastos**, **quincena** o **estrategia de deudas**.` +
      NOTA_LOCAL,
    tipoAccion: "ninguna",
    modoLocal: true,
  };
}
