import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X, Pill, Check, AlertTriangle, Calendar, BadgePercent, CreditCard } from "lucide-react";
import { aprobarPedidoFarmaciaNomina, calcularQuincenasConsecutivas } from "../lib/db";
import {
  FARMACIA_LOS_HIDALGOS,
  calcularResumenNominaFarmacia,
  calcularSaldoNominaUsado,
  todayStr,
} from "../lib/inventario";

const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function formatMoney(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return "RD$" + v.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function sugerirCategoria(producto, categoriasGasto = []) {
  if (!categoriasGasto || categoriasGasto.length === 0) return producto?.category || "Salud";
  const porNombre = categoriasGasto.find(
    (c) => (c.nombre || "").toLowerCase() === (producto?.category || "").toLowerCase()
  );
  if (porNombre) return porNombre.nombre;
  const salud = categoriasGasto.find((c) => /salud|farmacia|medicin|médic|medic/i.test(c.nombre || ""));
  if (salud) return salud.nombre;
  return categoriasGasto[0].nombre;
}

export default function ModalAprobarPedidoFarmacia({
  producto,
  entidadNombre,
  categoriasGasto = [],
  comprasProrateadas = [],
  onClose,
  onApproved,
}) {
  const pedido = producto?.ultimoPedidoAutomatico || {};
  const entName = entidadNombre || pedido.entidadName || FARMACIA_LOS_HIDALGOS.name;
  const esHidalgos = /los\s+hidalgos/i.test(entName);

  const [cantidad, setCantidad] = useState(String(pedido.cantidad || producto?.cantidadPedidoAuto || 1));
  const [precioUnitario, setPrecioUnitario] = useState(
    String(pedido.precioUnitario || producto?.price || "")
  );
  const [compraViaNomina, setCompraViaNomina] = useState(
    pedido.compraViaNomina != null ? !!pedido.compraViaNomina : esHidalgos
  );
  const [descuentoPct, setDescuentoPct] = useState(
    String(pedido.descuentoPct ?? FARMACIA_LOS_HIDALGOS.descuentoNominaPct)
  );
  const [cuotas, setCuotas] = useState(
    String(pedido.cuotasNomina ?? FARMACIA_LOS_HIDALGOS.cuotasNomina)
  );
  const [categoria, setCategoria] = useState(() => sugerirCategoria(producto, categoriasGasto));
  const [sumarInventario, setSumarInventario] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const saldoUsado = useMemo(
    () => calcularSaldoNominaUsado(comprasProrateadas),
    [comprasProrateadas]
  );

  const resumen = useMemo(
    () =>
      calcularResumenNominaFarmacia({
        precioUnitario: parseFloat(precioUnitario) || 0,
        cantidad: parseInt(cantidad, 10) || 1,
        descuentoPct: compraViaNomina ? parseFloat(descuentoPct) || 0 : 0,
        cuotas: compraViaNomina ? parseInt(cuotas, 10) || 4 : 1,
        limiteCredito: FARMACIA_LOS_HIDALGOS.limiteCreditoNomina,
        saldoUsado,
      }),
    [precioUnitario, cantidad, compraViaNomina, descuentoPct, cuotas, saldoUsado]
  );

  const quincenasPreview = useMemo(() => {
    if (!compraViaNomina || resumen.totalNeto <= 0) return [];
    const qs = calcularQuincenasConsecutivas(todayStr(), resumen.cuotas, true);
    const cuotaBase = Math.round((resumen.totalNeto / resumen.cuotas) * 100) / 100;
    return qs.map((q, i) => ({
      ...q,
      monto:
        i === resumen.cuotas - 1
          ? Math.round((resumen.totalNeto - cuotaBase * i) * 100) / 100
          : cuotaBase,
    }));
  }, [compraViaNomina, resumen]);

  const pctUsado = Math.min(
    100,
    Math.round(((saldoUsado + (compraViaNomina ? resumen.totalNeto : 0)) / FARMACIA_LOS_HIDALGOS.limiteCreditoNomina) * 100)
  );

  const handleAprobar = async () => {
    if (compraViaNomina && resumen.totalNeto <= 0) {
      setError("Ingresa el precio unitario del medicamento para calcular el prorrateo.");
      return;
    }
    if (compraViaNomina && !categoria) {
      setError("Selecciona una categoría de gasto para asignar las cuotas.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await aprobarPedidoFarmaciaNomina({
        producto,
        entidadNombre: entName,
        cantidad: resumen.cantidad,
        montoBruto: resumen.subtotal,
        descuentoPct: resumen.descuentoPct,
        cuotas: resumen.cuotas,
        categoria,
        compraViaNomina,
        sumarInventario,
        fecha: todayStr(),
      });
      if (onApproved) onApproved(result);
      onClose();
    } catch (err) {
      setError(err.message || "No se pudo aprobar el pedido.");
    } finally {
      setSaving(false);
    }
  };

  if (!producto) return null;

  const modalNode = (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1200,
        background: "rgba(0,0,0,0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        style={{
          width: "min(480px, 100%)",
          maxHeight: "90vh",
          overflowY: "auto",
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: 14,
          padding: 18,
          boxShadow: "0 20px 50px rgba(0,0,0,0.45)",
          color: "var(--ink)",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: "var(--sage-bg)",
                color: "var(--sage)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Pill size={18} />
            </span>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.2 }}>
                Aprobar pedido: {producto.name}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
                {entName}
                {pedido.fecha ? ` · Solicitado el ${new Date(pedido.fecha).toLocaleDateString("es-DO")}` : ""}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 2 }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Estado del límite de crédito vía nómina */}
        <div
          style={{
            background: "var(--paper)",
            border: `1px solid ${compraViaNomina && resumen.excedeLimite ? "var(--stamp)" : "var(--line)"}`,
            borderRadius: 10,
            padding: "10px 12px",
            marginBottom: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11.5, marginBottom: 6 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
              <CreditCard size={13} color="var(--sage)" /> Crédito de nómina ({entName})
            </span>
            <span className="despensa-mono" style={{ fontWeight: 700, color: resumen.excedeLimite && compraViaNomina ? "var(--stamp)" : "var(--sage)" }}>
              Disp: {formatMoney(resumen.creditoDisponible)}
            </span>
          </div>
          <div style={{ height: 6, borderRadius: 99, background: "var(--line)", overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${pctUsado}%`,
                background: compraViaNomina && resumen.excedeLimite ? "var(--stamp)" : "var(--sage)",
                transition: "width 0.2s ease",
              }}
            />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "var(--ink-soft)", marginTop: 4 }}>
            <span>En uso: {formatMoney(saldoUsado)}</span>
            <span>Límite: {formatMoney(FARMACIA_LOS_HIDALGOS.limiteCreditoNomina)}</span>
          </div>
        </div>

        {/* Cantidad y precio */}
        <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: 10, marginBottom: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 11, color: "var(--ink-soft)", fontWeight: 600 }}>Cantidad (cajas)</span>
            <input
              type="number"
              min="1"
              step="1"
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              className="despensa-mono"
              style={fieldStyle}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 11, color: "var(--ink-soft)", fontWeight: 600 }}>Precio unitario (RD$)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="Ej. 850.00"
              value={precioUnitario}
              onChange={(e) => setPrecioUnitario(e.target.value)}
              className="despensa-mono"
              style={fieldStyle}
            />
          </label>
        </div>

        {/* Toggle compra vía nómina */}
        <label
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
            padding: "10px 12px",
            borderRadius: 10,
            background: compraViaNomina ? "var(--sage-bg)" : "var(--paper)",
            border: `1px solid ${compraViaNomina ? "var(--sage)" : "var(--line)"}`,
            cursor: "pointer",
            marginBottom: 12,
          }}
        >
          <input
            type="checkbox"
            checked={compraViaNomina}
            onChange={(e) => setCompraViaNomina(e.target.checked)}
            style={{ marginTop: 2 }}
          />
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 5 }}>
              <BadgePercent size={14} color="var(--sage)" /> Compra vía nómina (auto-prorratear)
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
              Aplica descuento y divide el total automáticamente en cuotas quincenales iniciando en la próxima quincena.
            </div>
          </div>
        </label>

        {compraViaNomina && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.4fr", gap: 8, marginBottom: 12 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 11, color: "var(--ink-soft)", fontWeight: 600 }}>Descuento (%)</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={descuentoPct}
                  onChange={(e) => setDescuentoPct(e.target.value)}
                  className="despensa-mono"
                  style={fieldStyle}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 11, color: "var(--ink-soft)", fontWeight: 600 }}>Quincenas</span>
                <input
                  type="number"
                  min="1"
                  max="12"
                  step="1"
                  value={cuotas}
                  onChange={(e) => setCuotas(e.target.value)}
                  className="despensa-mono"
                  style={fieldStyle}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 11, color: "var(--ink-soft)", fontWeight: 600 }}>Categoría</span>
                <select
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  style={fieldStyle}
                >
                  {(categoriasGasto || []).map((c) => (
                    <option key={c.id || c.nombre} value={c.nombre}>
                      {c.nombre}
                    </option>
                  ))}
                  {(!categoriasGasto || categoriasGasto.length === 0) && (
                    <option value="Salud">Salud</option>
                  )}
                </select>
              </label>
            </div>

            {/* Desglose final */}
            <div
              style={{
                background: "var(--paper)",
                border: "1px solid var(--line)",
                borderRadius: 10,
                padding: "10px 12px",
                marginBottom: 12,
                fontSize: 12,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
                <span style={{ color: "var(--ink-soft)" }}>Subtotal ({resumen.cantidad} × {formatMoney(resumen.precioUnitario)})</span>
                <span className="despensa-mono">{formatMoney(resumen.subtotal)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5, color: "var(--sage)" }}>
                <span>Descuento nómina (−{resumen.descuentoPct}%)</span>
                <span className="despensa-mono">−{formatMoney(resumen.descuento)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 6, borderTop: "1px solid var(--line)", fontWeight: 700, fontSize: 13 }}>
                <span>Total neto a prorratear</span>
                <span className="despensa-mono">{formatMoney(resumen.totalNeto)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4, fontSize: 12, color: "var(--amber)", fontWeight: 700 }}>
                <span>Cuota quincenal ({resumen.cuotas} quincenas)</span>
                <span className="despensa-mono">{formatMoney(resumen.cuotaQuincenal)}</span>
              </div>

              {quincenasPreview.length > 0 && (
                <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed var(--line)" }}>
                  <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 5, display: "flex", alignItems: "center", gap: 4 }}>
                    <Calendar size={11} /> Descuento desde la próxima quincena:
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                    {quincenasPreview.map((q, i) => (
                      <span
                        key={`${q.year}-${q.month}-${q.quincena}-${i}`}
                        className="despensa-mono"
                        style={{
                          fontSize: 10.5,
                          padding: "3px 7px",
                          borderRadius: 6,
                          background: "var(--card)",
                          border: "1px solid var(--line)",
                        }}
                      >
                        {q.quincena} {MESES_CORTOS[q.month - 1]} {q.year}: <strong>{formatMoney(q.monto)}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {resumen.excedeLimite && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, fontSize: 11.5, color: "var(--stamp)", fontWeight: 600 }}>
                  <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                  Este pedido supera tu crédito disponible de {formatMoney(resumen.creditoDisponible)} (límite {formatMoney(FARMACIA_LOS_HIDALGOS.limiteCreditoNomina)}).
                </div>
              )}
            </div>
          </>
        )}

        <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "var(--ink-soft)", marginBottom: 14, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={sumarInventario}
            onChange={(e) => setSumarInventario(e.target.checked)}
          />
          <span>
            Sumar {resumen.cantidad * Math.max(1, Number(producto.unidadesPorPaquete) || 1)} unidades al inventario de {producto.name}
          </span>
        </label>

        {error && (
          <div style={{ fontSize: 12, color: "var(--stamp)", marginBottom: 10, fontWeight: 600 }}>
            {error}
          </div>
        )}

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            style={{
              padding: "8px 14px",
              fontSize: 12.5,
              fontWeight: 500,
              background: "var(--paper)",
              color: "var(--ink-soft)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleAprobar}
            disabled={saving}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 16px",
              fontSize: 12.5,
              fontWeight: 700,
              background: "var(--sage)",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: saving ? "wait" : "pointer",
            }}
          >
            <Check size={14} />
            {saving
              ? "Aprobando…"
              : compraViaNomina
              ? `Aprobar y prorratear (${resumen.cuotas} quincenas)`
              : "Aprobar pedido"}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalNode, document.body) : modalNode;
}

const fieldStyle = {
  width: "100%",
  padding: "7px 9px",
  fontSize: 12.5,
  borderRadius: 8,
  border: "1px solid var(--line)",
  background: "var(--card)",
  color: "var(--ink)",
  boxSizing: "border-box",
};
