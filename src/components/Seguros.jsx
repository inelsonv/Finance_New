import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Plus,
  Trash2,
  X,
  Pencil,
  Check,
  Shield,
  Car,
  HeartPulse,
  Home,
  Umbrella,
  Calendar,
  Landmark,
  ShieldPlus,
  CreditCard,
  Image as ImageIcon,
  Layers,
  Mail,
  CheckCircle2,
  Upload,
} from "lucide-react";
import {
  addSeguro,
  deleteSeguro,
  updateSeguroEstado,
  updateSeguro,
  uploadSeguroCarnetImage,
  addMovimiento,
  setChecklistItem,
} from "../lib/db";
import { confirm } from "../lib/confirm";
import {
  generarCuotasSeguro,
  obtenerCuotasSeguroActivas,
  resumenCuotasSeguro,
  periodoDeFechaCuota,
  construirPlanCuotasActualizado,
  construirPlanCuotasCarnetActualizado,
  checklistKeyCuotaSeguro,
} from "../lib/seguroCuotas";
import { calcularPeriodoPagoTarjeta } from "../lib/tarjetaCiclos";
import { formatearSaldoLealtad } from "../lib/programasLealtad";
import SeguroSaludCard, { ARS_ESTILOS, ARS_PRESETS } from "./SeguroSaludCard.jsx";
import { SeguroCarnetFotoModal, SeguroCarnetFotoUploader } from "./SeguroCarnetFotoModal.jsx";
import CrudTable, { CrudViewToggle, useIsMobile } from "./CrudTable.jsx";
import ReglaCorreoProveedorFields from "./ReglaCorreoProveedorFields.jsx";
import GmailPagosSyncModal from "./GmailPagosSyncModal.jsx";

const TIPOS = ["Vehículo", "Salud", "Vida", "Hogar/Propiedad", "Otro"];
const ESTADOS = ["Activo", "Vencido", "Cancelado"];
const FRECUENCIAS_PRIMA = ["Mensual", "Trimestral", "Semestral", "Anual", "Único pago"];
const METODOS_CUOTA = ["Tarjeta de crédito", "Transferencia", "Débito", "Efectivo"];

const TIPO_ICONS = {
  Vehículo: Car,
  Salud: HeartPulse,
  Vida: HeartPulse,
  "Hogar/Propiedad": Home,
  Otro: Umbrella,
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function formatMoney(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = String(dateStr).split("-");
  return y && m && d ? `${d}/${m}/${y}` : dateStr;
}

function diasHasta(fecha) {
  if (!fecha) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const target = new Date(fecha + "T00:00:00");
  return Math.round((target - hoy) / 86400000);
}

const emptyForm = (tipoInicial = TIPOS[0], tarjetaDefaultId = "") => ({
  nombre: "",
  tipo: tipoInicial,
  entidadId: "",
  activoId: "",
  numeroPoliza: "",
  fechaInicio: todayStr(),
  fechaVencimiento: "",
  primaMonto: "",
  primaFrecuencia: "Anual",
  diasAviso: "15",
  estado: "Activo",
  notas: "",
  arsNombre: "",
  planNombre: "",
  numeroAfiliado: "",
  nss: "",
  titularNombre: "",
  dependientes: "",
  telefonoAutorizaciones: "",
  colorPlastico: "primera-humano",
  carnetFotoFrente: "",
  carnetFotoReverso: "",
  // Plan de pago en cuotas
  planCuotasActivo: false,
  cuotasTotal: "4",
  cuotaMonto: "",
  cuotasFrecuencia: "Mensual",
  cuotasFechaPrimera: todayStr(),
  primeraCuotaPagada: false,
  cuotasMetodoPago: tarjetaDefaultId ? "Tarjeta de crédito" : "Transferencia",
  cuotasTarjetaId: tarjetaDefaultId,
  cuotasCategoriaPresupuesto: "Seguros",
  renuevaCarnetPorCuota: true,
  cuotasPrevias: [],
  // Detección por correo del proveedor (Gmail)
  autoPagoActivo: false,
  autoPagoRemitente: "",
  autoPagoPalabrasClave: "pago, recibo, marbete, carnet, poliza, cuota, comprobante",
  autoPagoUsarMontoCorreo: false,
  autoPagoMensajesProcesados: [],
  autoPagoUltimoDetectado: null,
});

function toEditForm(s, tarjetaDefaultId = "") {
  const plan = s.planCuotas || null;
  const cfgCorreo = s.autoPagoCorreo || null;
  return {
    nombre: s.nombre || "",
    tipo: s.tipo || TIPOS[0],
    entidadId: s.entidadId || "",
    activoId: s.activoId || "",
    numeroPoliza: s.numeroPoliza || "",
    fechaInicio: s.fechaInicio || todayStr(),
    fechaVencimiento: s.fechaVencimiento || "",
    primaMonto: s.primaMonto != null ? String(s.primaMonto) : "",
    primaFrecuencia: s.primaFrecuencia || "Anual",
    diasAviso: s.diasAviso != null ? String(s.diasAviso) : "15",
    estado: s.estado || "Activo",
    notas: s.notas || "",
    arsNombre: s.arsNombre || "",
    planNombre: s.planNombre || "",
    numeroAfiliado: s.numeroAfiliado || "",
    nss: s.nss || "",
    titularNombre: s.titularNombre || "",
    dependientes: s.dependientes || "",
    telefonoAutorizaciones: s.telefonoAutorizaciones || "",
    colorPlastico: s.colorPlastico || "primera-humano",
    carnetFotoFrente: s.carnetFotoFrente || "",
    carnetFotoReverso: s.carnetFotoReverso || "",
    planCuotasActivo: Boolean(plan?.activo),
    cuotasTotal: plan?.cantidad != null ? String(plan.cantidad) : "4",
    cuotaMonto: plan?.montoCuota != null ? String(plan.montoCuota) : "",
    cuotasFrecuencia: plan?.frecuencia || "Mensual",
    cuotasFechaPrimera: plan?.fechaPrimera || s.fechaInicio || todayStr(),
    primeraCuotaPagada: Boolean(plan?.cuotas?.[0]?.pagada),
    cuotasMetodoPago:
      plan?.metodoPago || (plan?.tarjetaId || tarjetaDefaultId ? "Tarjeta de crédito" : "Transferencia"),
    cuotasTarjetaId: plan?.tarjetaId || tarjetaDefaultId || "",
    cuotasCategoriaPresupuesto: plan?.categoriaPresupuesto || "Seguros",
    renuevaCarnetPorCuota: plan?.renuevaCarnetPorCuota !== false,
    cuotasPrevias: Array.isArray(plan?.cuotas) ? plan.cuotas : [],
    autoPagoActivo: Boolean(cfgCorreo?.activo),
    autoPagoRemitente: cfgCorreo?.remitente || "",
    autoPagoPalabrasClave:
      cfgCorreo?.palabrasClave || "pago, recibo, marbete, carnet, poliza, cuota, comprobante",
    autoPagoUsarMontoCorreo: Boolean(cfgCorreo?.usarMontoCorreo),
    autoPagoMensajesProcesados: Array.isArray(cfgCorreo?.mensajesProcesados)
      ? cfgCorreo.mensajesProcesados
      : [],
    autoPagoUltimoDetectado: cfgCorreo?.ultimoPagoDetectado || null,
  };
}

function RenovarCarnetEmailModal({ seguro, onClose, onSave, saving }) {
  const [frente, setFrente] = useState(seguro?.carnetFotoFrente || "");
  const [reverso, setReverso] = useState(seguro?.carnetFotoReverso || "");
  const [nuevaVigencia, setNuevaVigencia] = useState(seguro?.fechaVencimiento || "");
  const [error, setError] = useState(null);

  if (!seguro) return null;

  const resumen = resumenCuotasSeguro(seguro);
  const cuotaLabel = resumen?.cuotaPendienteCarnet
    ? `Cuota ${resumen.cuotaPendienteCarnet.numero}/${resumen.total}`
    : null;

  const handleConfirm = async () => {
    if (!frente && !reverso) {
      setError("Sube al menos la foto del frente del nuevo carnet o marbete.");
      return;
    }
    setError(null);
    await onSave({ frente, reverso, nuevaVigencia });
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Actualizar carnet recibido por email"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1300,
        background: "rgba(15, 23, 42, 0.72)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(100%, 480px)",
          maxHeight: "90vh",
          overflowY: "auto",
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: 16,
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 15, fontWeight: 700, color: "var(--ink)" }}>
              <Mail size={15} style={{ color: "var(--amber)" }} />
              <span>Nuevo carnet / marbete por email</span>
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 2 }}>
              {seguro.nombre}
              {cuotaLabel ? ` · ${cuotaLabel}` : ""}
              {seguro.entidadName ? ` · ${seguro.entidadName}` : ""}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--paper)",
              color: "var(--ink-soft)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <X size={15} />
          </button>
        </div>

        <SeguroCarnetFotoUploader
          frente={frente}
          reverso={reverso}
          onChangeFrente={setFrente}
          onChangeReverso={setReverso}
        />

        <div>
          <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>
            Vigencia de la póliza / carnet (opcional)
          </div>
          <input
            type="date"
            value={nuevaVigencia}
            onChange={(e) => setNuevaVigencia(e.target.value)}
            style={{
              width: "100%",
              padding: "8px 10px",
              border: "1px solid var(--line)",
              borderRadius: 8,
              fontSize: 13,
              background: "var(--paper)",
              color: "var(--ink)",
            }}
          />
        </div>

        {error && <div style={{ fontSize: 12, color: "var(--stamp)" }}>{error}</div>}

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "8px 14px",
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--card)",
              color: "var(--ink-soft)",
              fontSize: 12.5,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleConfirm}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 16px",
              borderRadius: 8,
              border: "none",
              background: "var(--sage)",
              color: "#ffffff",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: saving ? "not-allowed" : "pointer",
            }}
          >
            <Upload size={14} />
            {saving ? "Actualizando…" : "Guardar nuevo carnet"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function Seguros({
  seguros,
  entidades,
  activos,
  tarjetas = [],
  categoriasGasto = [],
  diasCobro = [15, 30],
  contratos = [],
  movimientos = [],
}) {
  const isMobile = useIsMobile();
  const tarjetasCreditoActivas = useMemo(
    () =>
      (tarjetas || []).filter(
        (t) => t.estado === "Activa" && (t.tipoTarjeta || "Crédito") !== "Débito"
      ),
    [tarjetas]
  );
  const tarjetaDefaultId = tarjetasCreditoActivas.length > 0 ? tarjetasCreditoActivas[0].id : "";

  const [showForm, setShowForm] = useState(false);
  const [showGmailSync, setShowGmailSync] = useState(false);
  const [vistaModo, setVistaModo] = useState(() => {
    try {
      const saved = localStorage.getItem("smart-finance-seguros-vista");
      if (saved === "tabla" || saved === "tarjetas") return saved;
    } catch {}
    return "tabla";
  });
  const [carnetAbiertoId, setCarnetAbiertoId] = useState(null);
  const [cuotasAbiertoId, setCuotasAbiertoId] = useState(null);
  const [carnetFotoModalSeguro, setCarnetFotoModalSeguro] = useState(null);
  const [renovarCarnetSeguro, setRenovarCarnetSeguro] = useState(null);
  const [renovandoCarnet, setRenovandoCarnet] = useState(false);
  const [pagandoCuotaKey, setPagandoCuotaKey] = useState(null);
  const [avisoPagoCuota, setAvisoPagoCuota] = useState(null);

  const reglasGmailActivasCount = useMemo(
    () =>
      (seguros || []).filter(
        (s) => s.estado !== "Cancelado" && s.autoPagoCorreo?.activo && s.autoPagoCorreo?.remitente
      ).length,
    [seguros]
  );

  const [form, setForm] = useState(() => emptyForm(TIPOS[0], tarjetaDefaultId));
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState(null);
  const [editSaving, setEditSaving] = useState(false);

  const categoriasOpciones = useMemo(() => {
    const names = (categoriasGasto || [])
      .map((c) => c?.nombre)
      .filter(Boolean);
    const hasSeguros = names.some((n) => n.toLowerCase() === "seguros");
    return hasSeguros ? names : ["Seguros", ...names];
  }, [categoriasGasto]);

  const resolverUrlCarnet = async (valor, seguroId, lado) => {
    const clean = String(valor || "").trim();
    if (!clean) return "";
    if (!clean.startsWith("data:image/")) return clean;
    try {
      const resp = await fetch(clean);
      const blob = await resp.blob();
      const url = await uploadSeguroCarnetImage(seguroId, lado, blob);
      return url || clean;
    } catch {
      return clean;
    }
  };

  const vehiculos = useMemo(() => (activos || []).filter((a) => a.tipo === "Vehículo"), [activos]);

  const cambiarVistaModo = (modo) => {
    setVistaModo(modo);
    try {
      localStorage.setItem("smart-finance-seguros-vista", modo);
    } catch {}
  };

  const startEdit = (s) => {
    setEditingId(s.id);
    setEditForm(toEditForm(s, tarjetaDefaultId));
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(null);
    setEditError(null);
  };

  const construirPlanDesdeForm = (f, carnetFrenteUrl, carnetReversoUrl) => {
    if (!f.planCuotasActivo) return null;
    const cantidad = Math.min(Math.max(parseInt(f.cuotasTotal, 10) || 0, 1), 36);
    const montoCuota = parseFloat(f.cuotaMonto) || 0;
    if (montoCuota <= 0 || !f.cuotasFechaPrimera) {
      throw new Error("Para el plan en cuotas ingresa monto por cuota y fecha del primer pago.");
    }
    const tarjetaSel = tarjetasCreditoActivas.find((t) => t.id === f.cuotasTarjetaId) || null;
    const usaTarjeta = f.cuotasMetodoPago === "Tarjeta de crédito" && Boolean(tarjetaSel);
    const cuotas = generarCuotasSeguro({
      cantidad,
      montoCuota,
      fechaPrimera: f.cuotasFechaPrimera,
      frecuencia: f.cuotasFrecuencia || "Mensual",
      primeraCuotaPagada: Boolean(f.primeraCuotaPagada),
      cuotasPrevias: f.cuotasPrevias || [],
      renuevaCarnetPorCuota: Boolean(f.renuevaCarnetPorCuota),
      tieneCarnetInicial: Boolean(carnetFrenteUrl || carnetReversoUrl),
    });
    return {
      activo: true,
      cantidad,
      montoCuota: Math.round(montoCuota * 100) / 100,
      frecuencia: f.cuotasFrecuencia || "Mensual",
      fechaPrimera: f.cuotasFechaPrimera,
      metodoPago: f.cuotasMetodoPago || (usaTarjeta ? "Tarjeta de crédito" : "Transferencia"),
      tarjetaId: usaTarjeta ? tarjetaSel.id : null,
      tarjetaNombre: usaTarjeta ? (tarjetaSel.alias || tarjetaSel.nombre || "Tarjeta") : "",
      tarjetaUltimos4: usaTarjeta ? (tarjetaSel.ultimos4 || "") : "",
      categoriaPresupuesto: (f.cuotasCategoriaPresupuesto || "Seguros").trim(),
      renuevaCarnetPorCuota: Boolean(f.renuevaCarnetPorCuota),
      cuotas,
    };
  };

  const formatearResumenLealtadGanada = (lealtadGanada = []) => {
    if (!Array.isArray(lealtadGanada) || lealtadGanada.length === 0) return "";
    return lealtadGanada
      .map((item) => `+${formatearSaldoLealtad(item.puntosGanados, item.programa?.unidad)} (${item.programa?.nombre || "Lealtad"})`)
      .join(" · ");
  };

  const registrarMovimientoDeCuota = async (seguroInfo, plan, cuota, fechaPagoEfectiva) => {
    const total = plan.cuotas?.length || plan.cantidad || 1;
    const tarjetaSel =
      plan.tarjetaId ? tarjetasCreditoActivas.find((t) => t.id === plan.tarjetaId) || null : null;
    const usaTarjeta = plan.metodoPago === "Tarjeta de crédito" && Boolean(tarjetaSel);
    const fechaMov = fechaPagoEfectiva || cuota.fechaPago || cuota.fechaVencimiento || todayStr();
    const infoCiclo = usaTarjeta
      ? calcularPeriodoPagoTarjeta(tarjetaSel, fechaMov, diasCobro)
      : null;
    const tarjetaNombre = usaTarjeta ? tarjetaSel.alias || tarjetaSel.nombre || "Tarjeta" : "";
    const periodoCuota = periodoDeFechaCuota(cuota.fechaVencimiento, diasCobro);
    const itemKey = checklistKeyCuotaSeguro(seguroInfo.id, cuota.numero);

    const movRef = await addMovimiento({
      type: "Gasto",
      category: plan.categoriaPresupuesto || "Seguros",
      amount: Number(cuota.monto) || 0,
      description: `${seguroInfo.nombre} · Cuota ${cuota.numero}/${total}`,
      date: fechaMov,
      clasificacion: "Fijo",
      metodoPago: usaTarjeta ? "Tarjeta de crédito" : plan.metodoPago || "Transferencia",
      entidadId: seguroInfo.entidadId || null,
      entidadName: seguroInfo.entidadName || "",
      tarjetaId: usaTarjeta ? tarjetaSel.id : null,
      tarjetaNombre,
      monedaTarjeta: usaTarjeta ? "RDS" : null,
      fechaPagoTarjeta: usaTarjeta ? infoCiclo?.fechaPagoStr || null : null,
      ...(periodoCuota ? { origenChecklist: { periodoKey: periodoCuota.periodoKey, itemKey } } : {}),
    });

    if (periodoCuota) {
      const periodoPagoTarjetaKey = infoCiclo?.periodoPago
        ? `${infoCiclo.periodoPago.year}-${infoCiclo.periodoPago.month}-${infoCiclo.periodoPago.quincena}`
        : null;
      await setChecklistItem(periodoCuota.periodoKey, itemKey, {
        pagado: true,
        metodoPago: usaTarjeta ? "Tarjeta de crédito" : plan.metodoPago || "Transferencia",
        montoPagado: Number(cuota.monto) || 0,
        nombre: `${seguroInfo.nombre} · Cuota ${cuota.numero}/${total}`,
        tarjetaId: usaTarjeta ? tarjetaSel.id : null,
        tarjetaNombre,
        tarjetaUltimos4: usaTarjeta ? tarjetaSel.ultimos4 || "" : "",
        fechaPagoTarjeta: usaTarjeta ? infoCiclo?.fechaPagoStr || null : null,
        periodoPagoTarjeta: usaTarjeta ? periodoPagoTarjetaKey : null,
      });
    }

    return {
      movimientoId: movRef?.id || null,
      lealtadGanada: movRef?.lealtadGanada || [],
      usaTarjeta,
      tarjetaSel,
      tarjetaNombre,
      fechaMov,
    };
  };

  const handleAdd = async () => {
    const nombre =
      form.nombre.trim() ||
      (form.tipo === "Salud" && form.arsNombre.trim()
        ? `Seguro Médico - ${form.arsNombre.trim()}`
        : "");
    if (!nombre) {
      setFormError(
        form.tipo === "Salud"
          ? "Ingresa un nombre o selecciona tu ARS (ej. Primera ARS de Humano)"
          : "Ingresa un nombre, ej. Seguro de vehículo - CR-V"
      );
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const entidad = entidades.find((e) => e.docId === form.entidadId);
      const activo = vehiculos.find((a) => a.id === form.activoId);
      const tempId = `seg_${Date.now()}`;
      const [carnetFotoFrente, carnetFotoReverso] = await Promise.all([
        resolverUrlCarnet(form.carnetFotoFrente, tempId, "frente"),
        resolverUrlCarnet(form.carnetFotoReverso, tempId, "reverso"),
      ]);
      const planCuotas = construirPlanDesdeForm(form, carnetFotoFrente, carnetFotoReverso);
      const primaCalculada =
        parseFloat(form.primaMonto) ||
        (planCuotas ? Math.round(planCuotas.cantidad * planCuotas.montoCuota * 100) / 100 : null);

      const autoPagoCorreo =
        form.autoPagoActivo || String(form.autoPagoRemitente || "").trim()
          ? {
              activo: Boolean(form.autoPagoActivo),
              remitente: String(form.autoPagoRemitente || "").trim(),
              palabrasClave: String(form.autoPagoPalabrasClave || "").trim(),
              usarMontoCorreo: Boolean(form.autoPagoUsarMontoCorreo),
              mensajesProcesados: [],
            }
          : null;

      const newDocRef = await addSeguro({
        nombre,
        tipo: form.tipo,
        entidadId: form.entidadId || null,
        entidadName: entidad ? entidad.name : "",
        activoId: form.tipo === "Vehículo" ? form.activoId || null : null,
        activoNombre: form.tipo === "Vehículo" ? activo?.nombre || "" : "",
        numeroPoliza: form.numeroPoliza.trim(),
        fechaInicio: form.fechaInicio || null,
        fechaVencimiento: form.fechaVencimiento || null,
        primaMonto: primaCalculada,
        primaFrecuencia: form.primaFrecuencia,
        diasAviso: parseInt(form.diasAviso, 10) || 15,
        estado: form.estado,
        notas: form.notas.trim(),
        arsNombre: form.tipo === "Salud" ? form.arsNombre.trim() : "",
        planNombre: form.tipo === "Salud" ? form.planNombre.trim() : "",
        numeroAfiliado: form.tipo === "Salud" ? form.numeroAfiliado.trim() : "",
        nss: form.tipo === "Salud" ? form.nss.trim() : "",
        titularNombre: form.tipo === "Salud" ? form.titularNombre.trim() : "",
        dependientes: form.tipo === "Salud" ? form.dependientes.trim() : "",
        telefonoAutorizaciones: form.tipo === "Salud" ? form.telefonoAutorizaciones.trim() : "",
        colorPlastico: form.tipo === "Salud" ? form.colorPlastico || "primera-humano" : "primera-humano",
        carnetFotoFrente,
        carnetFotoReverso,
        planCuotas,
        autoPagoCorreo,
      });

      const cuota1 = planCuotas?.cuotas?.[0];
      if (newDocRef?.id && cuota1?.pagada && !cuota1.movimientoId) {
        const resMov = await registrarMovimientoDeCuota(
          { id: newDocRef.id, nombre, entidadId: form.entidadId || null, entidadName: entidad ? entidad.name : "" },
          planCuotas,
          cuota1,
          cuota1.fechaPago || cuota1.fechaVencimiento
        );
        const planConMov = {
          ...planCuotas,
          cuotas: planCuotas.cuotas.map((c) =>
            c.numero === cuota1.numero
              ? {
                  ...c,
                  movimientoId: resMov.movimientoId,
                  metodoPago: resMov.usaTarjeta ? "Tarjeta de crédito" : planCuotas.metodoPago || "Transferencia",
                  tarjetaId: resMov.usaTarjeta ? resMov.tarjetaSel.id : null,
                  tarjetaNombre: resMov.tarjetaNombre,
                }
              : c
          ),
        };
        await updateSeguro(newDocRef.id, { planCuotas: planConMov });
        const lealtadTexto = formatearResumenLealtadGanada(resMov.lealtadGanada);
        if (planCuotas.renuevaCarnetPorCuota || lealtadTexto) {
          setAvisoPagoCuota({
            seguroId: newDocRef.id,
            seguroNombre: nombre,
            cuotaNumero: cuota1.numero,
            total: planCuotas.cuotas.length,
            renuevaCarnet: Boolean(planCuotas.renuevaCarnetPorCuota),
            lealtadTexto,
          });
        }
      }

      setForm(emptyForm(TIPOS[0], tarjetaDefaultId));
      setShowForm(false);
    } catch (err) {
      setFormError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    const nombre =
      editForm.nombre.trim() ||
      (editForm.tipo === "Salud" && editForm.arsNombre.trim()
        ? `Seguro Médico - ${editForm.arsNombre.trim()}`
        : "");
    if (!nombre) {
      setEditError("Ingresa un nombre para el seguro");
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const entidad = entidades.find((e) => e.docId === editForm.entidadId);
      const activo = vehiculos.find((a) => a.id === editForm.activoId);
      const [carnetFotoFrente, carnetFotoReverso] = await Promise.all([
        resolverUrlCarnet(editForm.carnetFotoFrente, editingId, "frente"),
        resolverUrlCarnet(editForm.carnetFotoReverso, editingId, "reverso"),
      ]);
      let planCuotas = construirPlanDesdeForm(editForm, carnetFotoFrente, carnetFotoReverso);
      const primaCalculada =
        parseFloat(editForm.primaMonto) ||
        (planCuotas ? Math.round(planCuotas.cantidad * planCuotas.montoCuota * 100) / 100 : null);

      const cuota1 = planCuotas?.cuotas?.[0];
      const eraNuevaActivacionConPago =
        Boolean(editForm.primeraCuotaPagada) &&
        !(editForm.cuotasPrevias?.length > 0) &&
        Boolean(cuota1?.pagada) &&
        !cuota1?.movimientoId;

      let lealtadTexto = "";
      if (eraNuevaActivacionConPago) {
        const resMov = await registrarMovimientoDeCuota(
          { id: editingId, nombre, entidadId: editForm.entidadId || null, entidadName: entidad ? entidad.name : "" },
          planCuotas,
          cuota1,
          cuota1.fechaPago || cuota1.fechaVencimiento
        );
        planCuotas = {
          ...planCuotas,
          cuotas: planCuotas.cuotas.map((c) =>
            c.numero === cuota1.numero
              ? {
                  ...c,
                  movimientoId: resMov.movimientoId,
                  metodoPago: resMov.usaTarjeta ? "Tarjeta de crédito" : planCuotas.metodoPago || "Transferencia",
                  tarjetaId: resMov.usaTarjeta ? resMov.tarjetaSel.id : null,
                  tarjetaNombre: resMov.tarjetaNombre,
                }
              : c
          ),
        };
        lealtadTexto = formatearResumenLealtadGanada(resMov.lealtadGanada);
      }

      const autoPagoCorreo =
        editForm.autoPagoActivo || String(editForm.autoPagoRemitente || "").trim()
          ? {
              activo: Boolean(editForm.autoPagoActivo),
              remitente: String(editForm.autoPagoRemitente || "").trim(),
              palabrasClave: String(editForm.autoPagoPalabrasClave || "").trim(),
              usarMontoCorreo: Boolean(editForm.autoPagoUsarMontoCorreo),
              mensajesProcesados: Array.isArray(editForm.autoPagoMensajesProcesados)
                ? editForm.autoPagoMensajesProcesados
                : [],
              ...(editForm.autoPagoUltimoDetectado
                ? { ultimoPagoDetectado: editForm.autoPagoUltimoDetectado }
                : {}),
            }
          : null;

      await updateSeguro(editingId, {
        nombre,
        tipo: editForm.tipo,
        entidadId: editForm.entidadId || null,
        entidadName: entidad ? entidad.name : "",
        activoId: editForm.tipo === "Vehículo" ? editForm.activoId || null : null,
        activoNombre: editForm.tipo === "Vehículo" ? activo?.nombre || "" : "",
        numeroPoliza: editForm.numeroPoliza.trim(),
        fechaInicio: editForm.fechaInicio || null,
        fechaVencimiento: editForm.fechaVencimiento || null,
        primaMonto: primaCalculada,
        primaFrecuencia: editForm.primaFrecuencia,
        diasAviso: parseInt(editForm.diasAviso, 10) || 15,
        estado: editForm.estado,
        notas: editForm.notas.trim(),
        arsNombre: editForm.tipo === "Salud" ? editForm.arsNombre.trim() : "",
        planNombre: editForm.tipo === "Salud" ? editForm.planNombre.trim() : "",
        numeroAfiliado: editForm.tipo === "Salud" ? editForm.numeroAfiliado.trim() : "",
        nss: editForm.tipo === "Salud" ? editForm.nss.trim() : "",
        titularNombre: editForm.tipo === "Salud" ? editForm.titularNombre.trim() : "",
        dependientes: editForm.tipo === "Salud" ? editForm.dependientes.trim() : "",
        telefonoAutorizaciones: editForm.tipo === "Salud" ? editForm.telefonoAutorizaciones.trim() : "",
        colorPlastico: editForm.tipo === "Salud" ? editForm.colorPlastico || "primera-humano" : "primera-humano",
        carnetFotoFrente,
        carnetFotoReverso,
        planCuotas,
        autoPagoCorreo,
      });

      if (eraNuevaActivacionConPago && (planCuotas?.renuevaCarnetPorCuota || lealtadTexto)) {
        setAvisoPagoCuota({
          seguroId: editingId,
          seguroNombre: nombre,
          cuotaNumero: cuota1.numero,
          total: planCuotas.cuotas.length,
          renuevaCarnet: Boolean(planCuotas?.renuevaCarnetPorCuota),
          lealtadTexto,
        });
      }

      cancelEdit();
    } catch (err) {
      setEditError(err.message || String(err));
    } finally {
      setEditSaving(false);
    }
  };

  const handlePagarCuotaDirecto = async (seguro, cuota, { soloRegistrarMovimiento = false } = {}) => {
    const plan = seguro?.planCuotas;
    if (!plan) return;
    const total = plan.cuotas?.length || plan.cantidad || 1;
    const tarjetaSel =
      plan.tarjetaId ? tarjetasCreditoActivas.find((t) => t.id === plan.tarjetaId) || null : null;
    const usaTarjeta = plan.metodoPago === "Tarjeta de crédito" && Boolean(tarjetaSel);
    const metodoLabel = usaTarjeta
      ? `Tarjeta de crédito (${tarjetaSel.alias || tarjetaSel.nombre}${tarjetaSel.ultimos4 ? ` •••• ${tarjetaSel.ultimos4}` : ""})`
      : plan.metodoPago || "Transferencia";

    const pregunta = soloRegistrarMovimiento
      ? `¿Registrar el movimiento de la cuota ${cuota.numero}/${total} (${formatMoney(cuota.monto)}) en ${metodoLabel} para sumar el consumo y generar tus puntos/millas?`
      : `¿Registrar pago de la cuota ${cuota.numero}/${total} de "${seguro.nombre}" por ${formatMoney(cuota.monto)} usando ${metodoLabel}?`;
    const ok = await confirm(pregunta, { confirmLabel: soloRegistrarMovimiento ? "Registrar y acreditar" : "Registrar pago" });
    if (!ok) return;

    const busyKey = `${seguro.id}-${cuota.numero}`;
    setPagandoCuotaKey(busyKey);
    try {
      const fechaUsar = soloRegistrarMovimiento
        ? (cuota.fechaPago || cuota.fechaVencimiento || todayStr())
        : todayStr();
      const resMov = await registrarMovimientoDeCuota(seguro, plan, cuota, fechaUsar);

      const planActualizado = construirPlanCuotasActualizado(seguro, cuota.numero, {
        pagada: true,
        fechaPago: resMov.fechaMov,
        metodoPago: resMov.usaTarjeta ? "Tarjeta de crédito" : plan.metodoPago || "Transferencia",
        tarjetaId: resMov.usaTarjeta ? resMov.tarjetaSel.id : null,
        tarjetaNombre: resMov.tarjetaNombre,
        movimientoId: resMov.movimientoId,
      });
      await updateSeguro(seguro.id, { planCuotas: planActualizado });

      const lealtadTexto = formatearResumenLealtadGanada(resMov.lealtadGanada);
      if (plan.renuevaCarnetPorCuota || lealtadTexto) {
        setAvisoPagoCuota({
          seguroId: seguro.id,
          seguroNombre: seguro.nombre,
          cuotaNumero: cuota.numero,
          total,
          renuevaCarnet: Boolean(plan.renuevaCarnetPorCuota && !soloRegistrarMovimiento),
          lealtadTexto,
        });
      }
    } finally {
      setPagandoCuotaKey(null);
    }
  };

  const handleGuardarCarnetRenovado = async ({ frente, reverso, nuevaVigencia }) => {
    if (!renovarCarnetSeguro) return;
    setRenovandoCarnet(true);
    try {
      const [frenteUrl, reversoUrl] = await Promise.all([
        resolverUrlCarnet(frente, renovarCarnetSeguro.id, "frente"),
        resolverUrlCarnet(reverso, renovarCarnetSeguro.id, "reverso"),
      ]);
      const planActualizado = construirPlanCuotasCarnetActualizado(
        renovarCarnetSeguro,
        todayStr()
      );
      const patch = {
        carnetFotoFrente: frenteUrl,
        carnetFotoReverso: reversoUrl,
      };
      if (planActualizado) patch.planCuotas = planActualizado;
      if (nuevaVigencia) patch.fechaVencimiento = nuevaVigencia;
      await updateSeguro(renovarCarnetSeguro.id, patch);
      setRenovarCarnetSeguro(null);
      if (avisoPagoCuota?.seguroId === renovarCarnetSeguro.id) {
        setAvisoPagoCuota(null);
      }
    } finally {
      setRenovandoCarnet(false);
    }
  };

  const renderPlanCuotasPanel = (s) => {
    const cuotas = obtenerCuotasSeguroActivas(s);
    const resumen = resumenCuotasSeguro(s);
    if (!resumen || cuotas.length === 0) return null;
    const plan = s.planCuotas;
    const tarjetaAsociada =
      plan?.tarjetaId ? tarjetas.find((t) => t.id === plan.tarjetaId) : null;
    const medioTexto =
      plan?.metodoPago === "Tarjeta de crédito" && (tarjetaAsociada || plan?.tarjetaNombre)
        ? `${tarjetaAsociada?.alias || tarjetaAsociada?.nombre || plan.tarjetaNombre}${
            tarjetaAsociada?.ultimos4 || plan?.tarjetaUltimos4
              ? ` •••• ${tarjetaAsociada?.ultimos4 || plan.tarjetaUltimos4}`
              : ""
          }`
        : plan?.metodoPago || "Transferencia";

    return (
      <div
        style={{
          marginTop: 12,
          padding: "11px 12px",
          borderRadius: 10,
          border: "1px solid var(--line)",
          background: "var(--paper)",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
            <Layers size={14} style={{ color: "var(--sage)", flexShrink: 0 }} />
            <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>
              Plan en cuotas · {resumen.pagadasCount}/{resumen.total} pagadas
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <CreditCard size={12} /> {medioTexto}
            </span>
            <span>·</span>
            <span>Presupuesto: {plan?.categoriaPresupuesto || "Seguros"}</span>
          </div>
        </div>

        {/* Recordatorio de subir nuevo carnet/marbete enviado por email tras pagar cuota */}
        {resumen.cuotaPendienteCarnet && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
              padding: "9px 11px",
              borderRadius: 9,
              background: "var(--amber-bg)",
              border: "1px solid rgba(196, 138, 32, 0.35)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              <Mail size={15} style={{ color: "var(--amber)", flexShrink: 0 }} />
              <div style={{ fontSize: 12, color: "var(--ink)", lineHeight: 1.35 }}>
                <strong>
                  Cuota {resumen.cuotaPendienteCarnet.numero}/{resumen.total} pagada:
                </strong>{" "}
                cuando te llegue el nuevo carnet o marbete por email, súbelo para actualizar tu Wallet e Inicio.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRenovarCarnetSeguro(s)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "6px 11px",
                borderRadius: 8,
                border: "none",
                background: "#c48a20",
                color: "#ffffff",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              <Upload size={12} />
              Subir nuevo carnet
            </button>
          </div>
        )}

        {/* Lista de cuotas */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {cuotas.map((c) => {
            const busy = pagandoCuotaKey === `${s.id}-${c.numero}`;
            const dias = !c.pagada ? diasHasta(c.fechaVencimiento) : null;
            const vencida = dias != null && dias < 0;
            return (
              <div
                key={c.numero}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "7px 10px",
                  borderRadius: 8,
                  background: "var(--card)",
                  border: "1px solid var(--line-soft)",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <span
                    className="despensa-mono"
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: c.pagada ? "var(--sage)" : vencida ? "var(--stamp)" : "var(--ink)",
                    }}
                  >
                    {c.numero}/{resumen.total}
                  </span>
                  <span className="despensa-mono" style={{ fontSize: 12, color: "var(--ink)" }}>
                    {formatDateDisplay(c.fechaVencimiento)}
                  </span>
                  <span className="despensa-mono" style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                    {formatMoney(c.monto)}
                  </span>
                  {c.pagada ? (
                    <span style={{ fontSize: 11, color: "var(--sage)", display: "inline-flex", alignItems: "center", gap: 3, fontWeight: 600 }}>
                      <CheckCircle2 size={12} /> Pagada
                      {plan?.renuevaCarnetPorCuota && c.carnetActualizado ? " · Carnet al día" : ""}
                    </span>
                  ) : (
                    <span style={{ fontSize: 11, color: vencida ? "var(--stamp)" : "var(--ink-soft)" }}>
                      {vencida ? `Atrasada ${Math.abs(dias)}d` : dias === 0 ? "Vence hoy" : `En ${dias}d`}
                    </span>
                  )}
                </div>

                {!c.pagada ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handlePagarCuotaDirecto(s, c)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "5px 10px",
                      borderRadius: 7,
                      border: "1px solid var(--sage)",
                      background: "var(--sage-bg)",
                      color: "var(--sage)",
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: busy ? "not-allowed" : "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <Check size={12} />
                    {busy ? "Registrando…" : "Pagar cuota"}
                  </button>
                ) : !c.movimientoId ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handlePagarCuotaDirecto(s, c, { soloRegistrarMovimiento: true })}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "5px 10px",
                      borderRadius: 7,
                      border: "1px solid var(--line)",
                      background: "var(--paper)",
                      color: "var(--ink)",
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: busy ? "not-allowed" : "pointer",
                      whiteSpace: "nowrap",
                    }}
                    title="Registra este pago en Movimientos y acredita sus puntos o millas"
                  >
                    <CreditCard size={12} />
                    {busy ? "Acreditando…" : "Acreditar tarjeta / millas"}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderForm = (f, setF, onSave, savingFlag, error, onCancel, isEdit) => {
    const previewCuotas = f.planCuotasActivo
      ? generarCuotasSeguro({
          cantidad: parseInt(f.cuotasTotal, 10) || 4,
          montoCuota: parseFloat(f.cuotaMonto) || 0,
          fechaPrimera: f.cuotasFechaPrimera,
          frecuencia: f.cuotasFrecuencia || "Mensual",
          primeraCuotaPagada: Boolean(f.primeraCuotaPagada),
          cuotasPrevias: f.cuotasPrevias || [],
          renuevaCarnetPorCuota: Boolean(f.renuevaCarnetPorCuota),
        })
      : [];

    const handleTogglePlanCuotas = (activo) => {
      if (!activo) {
        setF({ ...f, planCuotasActivo: false });
        return;
      }
      const cant = Math.max(1, parseInt(f.cuotasTotal, 10) || 4);
      const prima = parseFloat(f.primaMonto) || 0;
      const montoSugerido =
        f.cuotaMonto || (prima > 0 ? String(Math.round((prima / cant) * 100) / 100) : "");
      setF({
        ...f,
        planCuotasActivo: true,
        cuotaMonto: montoSugerido,
        cuotasFechaPrimera: f.cuotasFechaPrimera || f.fechaInicio || todayStr(),
        cuotasTarjetaId: f.cuotasTarjetaId || tarjetaDefaultId,
        cuotasMetodoPago:
          f.cuotasMetodoPago ||
          (f.cuotasTarjetaId || tarjetaDefaultId ? "Tarjeta de crédito" : "Transferencia"),
      });
    };

    const handleChangeCantidadCuotas = (val) => {
      const n = parseInt(val, 10);
      const m = parseFloat(f.cuotaMonto);
      const nextPrima =
        Number.isFinite(n) && n > 0 && Number.isFinite(m) && m > 0
          ? String(Math.round(n * m * 100) / 100)
          : f.primaMonto;
      setF({ ...f, cuotasTotal: val, primaMonto: nextPrima });
    };

    const handleChangeMontoCuota = (val) => {
      const n = parseInt(f.cuotasTotal, 10);
      const m = parseFloat(val);
      const nextPrima =
        Number.isFinite(n) && n > 0 && Number.isFinite(m) && m > 0
          ? String(Math.round(n * m * 100) / 100)
          : f.primaMonto;
      setF({ ...f, cuotaMonto: val, primaMonto: nextPrima });
    };

    return (
      <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
        <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8, marginBottom: 8 }}>
          <input
            autoFocus
            placeholder={f.tipo === "Salud" ? "Nombre, ej. Primera ARS de Humano - Plan Complementario" : "Nombre, ej. Seguro de vehículo - Seguros Pepín"}
            value={f.nombre}
            onChange={(e) => setF({ ...f, nombre: e.target.value })}
            style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
          <select
            value={f.tipo}
            onChange={(e) => setF({ ...f, tipo: e.target.value })}
            style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
          >
            {TIPOS.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        {f.tipo === "Salud" && (() => {
          const presetActivo = ARS_PRESETS.find((p) => p.arsNombre.toLowerCase() === (f.arsNombre || "").trim().toLowerCase());
          return (
            <div
              style={{
                border: "1px solid var(--line)",
                borderRadius: 10,
                padding: 12,
                marginBottom: 10,
                background: "var(--paper)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
                  <ShieldPlus size={14} style={{ color: "var(--sage)" }} />
                  Simulador de Plástico / Carnet ARS
                </span>
                <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                  También aparecerá en tu Wallet y en Salud
                </span>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                {ARS_PRESETS.map((preset) => {
                  const selected = (f.arsNombre || "").trim().toLowerCase() === preset.arsNombre.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setF({
                          ...f,
                          arsNombre: preset.arsNombre,
                          colorPlastico: preset.colorPlastico,
                          telefonoAutorizaciones: f.telefonoAutorizaciones || preset.telefonoAutorizaciones,
                          nombre: f.nombre.trim() ? f.nombre : `Seguro Médico - ${preset.arsNombre}`,
                        })
                      }
                      style={{
                        padding: "4px 10px",
                        fontSize: 11.5,
                        fontWeight: selected ? 600 : 500,
                        borderRadius: 6,
                        border: `1px solid ${selected ? "var(--sage)" : "var(--line)"}`,
                        background: selected ? "var(--sage-bg)" : "var(--card)",
                        color: selected ? "var(--sage)" : "var(--ink-soft)",
                        cursor: "pointer",
                      }}
                    >
                      {preset.arsNombre}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14, alignItems: "start" }}>
                <div>
                  <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                    <input
                      placeholder="ARS (ej. Primera ARS de Humano)"
                      value={f.arsNombre}
                      onChange={(e) => setF({ ...f, arsNombre: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                    />
                    <input
                      placeholder="Plan (ej. Complementario, Máximo, PDSS)"
                      value={f.planNombre}
                      onChange={(e) => setF({ ...f, planNombre: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                    />
                  </div>

                  {presetActivo?.planesComunes?.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 8 }}>
                      {presetActivo.planesComunes.map((plan) => (
                        <button
                          key={plan}
                          type="button"
                          onClick={() => setF({ ...f, planNombre: plan })}
                          style={{
                            padding: "3px 8px",
                            fontSize: 10.5,
                            borderRadius: 5,
                            border: `1px solid ${f.planNombre === plan ? "var(--sage)" : "var(--line)"}`,
                            background: f.planNombre === plan ? "var(--sage-bg)" : "var(--card)",
                            color: f.planNombre === plan ? "var(--sage)" : "var(--ink-soft)",
                            cursor: "pointer",
                          }}
                        >
                          {plan}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                    <input
                      className="despensa-mono"
                      placeholder="No. de Carnet / Afiliado (Plástico)"
                      value={f.numeroAfiliado}
                      onChange={(e) => setF({ ...f, numeroAfiliado: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                    />
                    <input
                      className="despensa-mono"
                      placeholder="NSS (Seguridad Social)"
                      value={f.nss}
                      onChange={(e) => setF({ ...f, nss: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                    />
                  </div>

                  <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                    <input
                      placeholder="Nombre del titular en el plástico"
                      value={f.titularNombre}
                      onChange={(e) => setF({ ...f, titularNombre: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                    />
                    <input
                      placeholder="Tel. autorizaciones / emergencias"
                      value={f.telefonoAutorizaciones}
                      onChange={(e) => setF({ ...f, telefonoAutorizaciones: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                    />
                  </div>

                  <input
                    placeholder="Dependientes / Beneficiarios (opcional, ej. Esposa, Hijo)"
                    value={f.dependientes}
                    onChange={(e) => setF({ ...f, dependientes: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)", marginBottom: 10 }}
                  />

                  <div>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>Diseño / Color del plástico</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {Object.entries(ARS_ESTILOS).map(([key, est]) => {
                        const active = (f.colorPlastico || "primera-humano") === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setF({ ...f, colorPlastico: key })}
                            title={est.label}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                              padding: "4px 8px",
                              borderRadius: 6,
                              border: `1px solid ${active ? "var(--sage)" : "var(--line)"}`,
                              background: active ? "var(--sage-bg)" : "var(--card)",
                              color: active ? "var(--ink)" : "var(--ink-soft)",
                              fontSize: 11,
                              cursor: "pointer",
                            }}
                          >
                            <span style={{ width: 12, height: 12, borderRadius: 3, background: est.bg, border: "1px solid rgba(255,255,255,0.25)" }} />
                            {est.label.split(" (")[0]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                  <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6, alignSelf: "flex-start" }}>
                    Vista previa del plástico (toca para voltear):
                  </div>
                  <SeguroSaludCard seguro={f} interactive />
                </div>
              </div>
            </div>
          );
        })()}

        {f.tipo === "Vehículo" && (
          <div style={{ marginBottom: 8 }}>
            {vehiculos.length === 0 ? (
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)", padding: "4px 0" }}>
                No tienes vehículos registrados en Activos todavía (opcional).
              </div>
            ) : (
              <select
                value={f.activoId}
                onChange={(e) => setF({ ...f, activoId: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
              >
                <option value="">Vincular a un vehículo de Activos (opcional)…</option>
                {vehiculos.map((a) => (
                  <option key={a.id} value={a.id}>{a.nombre}</option>
                ))}
              </select>
            )}
          </div>
        )}

        <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 8, marginBottom: 8 }}>
          <select
            value={f.entidadId}
            onChange={(e) => setF({ ...f, entidadId: e.target.value })}
            style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
          >
            <option value="">Aseguradora (opcional)</option>
            {entidades
              .filter((e) => e.type === "Aseguradora")
              .map((e) => (
                <option key={e.docId} value={e.docId}>{e.name}</option>
              ))}
          </select>
          {entidades.filter((e) => e.type === "Aseguradora").length === 0 && (
            <div style={{ gridColumn: "1 / -1", fontSize: 10.5, color: "var(--ink-soft)", marginTop: -4 }}>
              No tienes entidades de tipo "Aseguradora" — créala primero en el módulo de Entidades.
            </div>
          )}
          <input
            placeholder="No. de póliza"
            value={f.numeroPoliza}
            onChange={(e) => setF({ ...f, numeroPoliza: e.target.value })}
            style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
        </div>

        <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Fecha de inicio</div>
            <input
              type="date"
              value={f.fechaInicio}
              onChange={(e) => setF({ ...f, fechaInicio: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
          <div>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Vigencia hasta (vencimiento)</div>
            <input
              type="date"
              value={f.fechaVencimiento}
              onChange={(e) => setF({ ...f, fechaVencimiento: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
        </div>

        <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 10 }}>
          <input
            className="despensa-mono"
            type="number"
            step="0.01"
            min="0"
            placeholder="Prima total (monto)"
            value={f.primaMonto}
            onChange={(e) => setF({ ...f, primaMonto: e.target.value })}
            style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
          <select
            value={f.primaFrecuencia}
            onChange={(e) => setF({ ...f, primaFrecuencia: e.target.value })}
            style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
          >
            {FRECUENCIAS_PRIMA.map((fr) => (
              <option key={fr} value={fr}>{fr}</option>
            ))}
          </select>
          <input
            className="despensa-mono"
            type="number"
            min="0"
            placeholder="Avisar (días antes)"
            value={f.diasAviso}
            onChange={(e) => setF({ ...f, diasAviso: e.target.value })}
            style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
        </div>

        {/* Plan de pago en cuotas conectado a Presupuesto, Checklist y Tarjeta de crédito */}
        <div
          style={{
            border: "1px solid var(--line)",
            borderRadius: 10,
            padding: 12,
            marginBottom: 10,
            background: "var(--paper)",
          }}
        >
          <label
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              cursor: "pointer",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
              <Layers size={15} style={{ color: "var(--sage)" }} />
              Pagar en cuotas (agregar al Presupuesto y Checklist)
            </span>
            <input
              type="checkbox"
              checked={Boolean(f.planCuotasActivo)}
              onChange={(e) => handleTogglePlanCuotas(e.target.checked)}
              style={{ width: 17, height: 17, accentColor: "var(--sage)", cursor: "pointer" }}
            />
          </label>

          {f.planCuotasActivo && (
            <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1.2fr", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Cantidad de cuotas</div>
                  <input
                    className="despensa-mono"
                    type="number"
                    min="1"
                    max="36"
                    value={f.cuotasTotal}
                    onChange={(e) => handleChangeCantidadCuotas(e.target.value)}
                    placeholder="4"
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  />
                </div>
                <div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Monto por cuota</div>
                  <input
                    className="despensa-mono"
                    type="number"
                    step="0.01"
                    min="0"
                    value={f.cuotaMonto}
                    onChange={(e) => handleChangeMontoCuota(e.target.value)}
                    placeholder="1400"
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  />
                </div>
                <div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Frecuencia</div>
                  <select
                    value={f.cuotasFrecuencia}
                    onChange={(e) => setF({ ...f, cuotasFrecuencia: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  >
                    <option value="Mensual">Mensual (mismo día)</option>
                    <option value="Quincenal">Quincenal (c/15 días)</option>
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Fecha 1er pago</div>
                  <input
                    type="date"
                    value={f.cuotasFechaPrimera}
                    onChange={(e) => setF({ ...f, cuotasFechaPrimera: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  />
                </div>
              </div>

              <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr 1fr", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Método de pago</div>
                  <select
                    value={f.cuotasMetodoPago}
                    onChange={(e) => setF({ ...f, cuotasMetodoPago: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  >
                    {METODOS_CUOTA.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                {f.cuotasMetodoPago === "Tarjeta de crédito" ? (
                  <div>
                    <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Tarjeta de crédito</div>
                    <select
                      value={f.cuotasTarjetaId}
                      onChange={(e) => setF({ ...f, cuotasTarjetaId: e.target.value })}
                      style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                    >
                      <option value="">Seleccionar tarjeta…</option>
                      {tarjetasCreditoActivas.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.alias || t.nombre}
                          {t.ultimos4 ? ` •••• ${t.ultimos4}` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div />
                )}

                <div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Categoría presupuesto</div>
                  <select
                    value={f.cuotasCategoriaPresupuesto}
                    onChange={(e) => setF({ ...f, cuotasCategoriaPresupuesto: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  >
                    {categoriasOpciones.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--ink)", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={Boolean(f.renuevaCarnetPorCuota)}
                    onChange={(e) => setF({ ...f, renuevaCarnetPorCuota: e.target.checked })}
                    style={{ accentColor: "var(--sage)" }}
                  />
                  <span>Recibo un marbete o carnet nuevo por email con cada cuota pagada</span>
                </label>

                {(!isEdit || !(f.cuotasPrevias?.length > 0)) && (
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--ink)", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={Boolean(f.primeraCuotaPagada)}
                      onChange={(e) => setF({ ...f, primeraCuotaPagada: e.target.checked })}
                      style={{ accentColor: "var(--sage)" }}
                    />
                    <span>Ya realicé el primer pago (marcar cuota 1 como pagada)</span>
                  </label>
                )}
              </div>

              {previewCuotas.length > 0 && (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "var(--card)",
                    border: "1px solid var(--line-soft)",
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 6 }}>
                    Calendario automático en Presupuesto y Checklist ({previewCuotas.length} cuotas · Total{" "}
                    <span className="despensa-mono">
                      {formatMoney(previewCuotas.reduce((s, c) => s + c.monto, 0))}
                    </span>
                    ):
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 11.5 }}>
                    {previewCuotas.map((c) => {
                      const pInfo = periodoDeFechaCuota(c.fechaVencimiento, diasCobro);
                      const mesesCortos = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
                      const quincenaTag = pInfo
                        ? `${mesesCortos[pInfo.month - 1]} ${pInfo.year} ${pInfo.quincena}`
                        : "";
                      return (
                        <span
                          key={c.numero}
                          className="despensa-mono"
                          style={{
                            padding: "3px 8px",
                            borderRadius: 6,
                            background: c.pagada ? "var(--sage-bg)" : "var(--paper)",
                            color: c.pagada ? "var(--sage)" : "var(--ink)",
                            border: "1px solid var(--line-soft)",
                          }}
                        >
                          {c.numero}/{previewCuotas.length} · {formatDateDisplay(c.fechaVencimiento)}
                          {quincenaTag ? ` (${quincenaTag})` : ""} · {formatMoney(c.monto)}
                          {c.pagada ? " ✓" : ""}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {isEdit && (
          <div style={{ marginBottom: 8 }}>
            <select
              value={f.estado}
              onChange={(e) => setF({ ...f, estado: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              {ESTADOS.map((e) => (
                <option key={e} value={e}>{e}</option>
              ))}
            </select>
          </div>
        )}

        <ReglaCorreoProveedorFields
          mostrarMetodoPago={false}
          activo={f.autoPagoActivo}
          remitente={f.autoPagoRemitente}
          palabrasClave={f.autoPagoPalabrasClave}
          usarMontoCorreo={f.autoPagoUsarMontoCorreo}
          montoReferencia={f.cuotaMonto || f.primaMonto}
          presetsIds={["seguros-pepin"]}
          titulo="Detectar pago y marbete/carnet por correo de la aseguradora (Gmail)"
          onChangeRegla={(r) =>
            setF({
              ...f,
              autoPagoActivo: r.activo,
              autoPagoRemitente: r.remitente,
              autoPagoPalabrasClave: r.palabrasClave,
              autoPagoUsarMontoCorreo: r.usarMontoCorreo,
            })
          }
        />

        <SeguroCarnetFotoUploader
          frente={f.carnetFotoFrente || ""}
          reverso={f.carnetFotoReverso || ""}
          onChangeFrente={(val) => setF((prev) => ({ ...prev, carnetFotoFrente: val }))}
          onChangeReverso={(val) => setF((prev) => ({ ...prev, carnetFotoReverso: val }))}
        />

        <input
          placeholder="Notas (opcional)"
          value={f.notas}
          onChange={(e) => setF({ ...f, notas: e.target.value })}
          style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 10 }}
        />

        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={onSave}
            disabled={savingFlag}
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 16px", fontSize: 13, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: savingFlag ? "not-allowed" : "pointer" }}
          >
            {isEdit ? <Check size={14} /> : <Plus size={14} />} {savingFlag ? "Guardando…" : isEdit ? "Guardar cambios" : "Guardar seguro"}
          </button>
          {onCancel && (
            <button
              onClick={onCancel}
              style={{ padding: "7px 16px", fontSize: 13, fontWeight: 500, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer" }}
            >
              Cancelar
            </button>
          )}
        </div>
        {error && <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>{error}</div>}
      </div>
    );
  };

  return (
    <div>
      {avisoPagoCuota && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
            padding: "10px 14px",
            marginBottom: 12,
            borderRadius: 10,
            background: avisoPagoCuota.renuevaCarnet ? "var(--amber-bg)" : "var(--sage-bg)",
            border: avisoPagoCuota.renuevaCarnet
              ? "1px solid rgba(196, 138, 32, 0.4)"
              : "1px solid var(--sage)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--ink)" }}>
            <Mail
              size={15}
              style={{
                color: avisoPagoCuota.renuevaCarnet ? "var(--amber)" : "var(--sage)",
                flexShrink: 0,
              }}
            />
            <span>
              <strong>
                Cuota {avisoPagoCuota.cuotaNumero}/{avisoPagoCuota.total} pagada
              </strong>{" "}
              ({avisoPagoCuota.seguroNombre})
              {avisoPagoCuota.lealtadTexto ? (
                <>
                  {" · "}
                  <strong style={{ color: "var(--sage)" }}>{avisoPagoCuota.lealtadTexto}</strong>
                </>
              ) : null}
              {avisoPagoCuota.renuevaCarnet
                ? ". ¿Ya te llegó el nuevo carnet o marbete por email?"
                : "."}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {avisoPagoCuota.renuevaCarnet && (
              <button
                type="button"
                onClick={() => {
                  const seg = seguros.find((x) => x.id === avisoPagoCuota.seguroId);
                  if (seg) setRenovarCarnetSeguro(seg);
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "6px 11px",
                  borderRadius: 8,
                  border: "none",
                  background: "#c48a20",
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <Upload size={12} /> Subir nuevo carnet
              </button>
            )}
            <button
              type="button"
              onClick={() => setAvisoPagoCuota(null)}
              aria-label="Cerrar aviso"
              style={{
                width: 28,
                height: 28,
                borderRadius: 7,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--ink-soft)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => {
              setForm(emptyForm("Salud", tarjetaDefaultId));
              setShowForm(true);
            }}
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", fontSize: 13, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer" }}
          >
            <ShieldPlus size={14} /> Agregar seguro de salud (ARS)
          </button>
          <button
            onClick={() => {
              if (!showForm) setForm(emptyForm(TIPOS[0], tarjetaDefaultId));
              setShowForm((s) => !s);
            }}
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", fontSize: 13, fontWeight: 500, background: "var(--ink)", color: "var(--paper)", border: "none", borderRadius: 8, cursor: "pointer" }}
          >
            {showForm ? <X size={14} /> : <Plus size={14} />}
            {showForm ? "Cancelar" : "Agregar otro seguro"}
          </button>
          <button
            type="button"
            onClick={() => setShowGmailSync(true)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 13px",
              fontSize: 12.5,
              fontWeight: 600,
              background: "var(--card)",
              color: "var(--ink)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              cursor: "pointer",
            }}
            title="Buscar pagos y carnets/marbetes enviados por aseguradoras en Gmail"
          >
            <Mail size={14} style={{ color: "var(--sage)" }} />
            Sincronizar Gmail
            {reglasGmailActivasCount > 0 && (
              <span className="despensa-mono" style={{ fontSize: 11, color: "var(--sage)" }}>
                ({reglasGmailActivasCount})
              </span>
            )}
          </button>
        </div>
        <CrudViewToggle mode={vistaModo} onChange={cambiarVistaModo} />
      </div>

      {showForm && renderForm(form, setForm, handleAdd, saving, formError, null, false)}

      {seguros.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          Todavía no tienes seguros registrados. Agrega tu seguro de salud (ARS y plástico digital), vehículo, vida, hogar o cualquier otro.
        </div>
      ) : !isMobile && vistaModo === "tabla" ? (
        <CrudTable
          rows={seguros}
          columns={[
            {
              key: "no",
              label: "No.",
              mono: true,
              render: (_s, idx) => <span style={{ color: "var(--ink-soft)", fontWeight: 600 }}>{idx + 1}</span>,
            },
            {
              key: "nombre",
              label: "Seguro / ARS",
              wrap: true,
              render: (s) => {
                const res = resumenCuotasSeguro(s);
                return (
                  <div>
                    <div style={{ fontWeight: 600, color: "var(--ink)" }}>{s.nombre}</div>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                      {s.arsNombre || s.entidadName || s.activoNombre || "Sin aseguradora"}
                      {res && (
                        <span>
                          {" · "}Cuotas {res.pagadasCount}/{res.total}
                          {res.cuotaPendienteCarnet ? " · Nuevo carnet pendiente" : ""}
                        </span>
                      )}
                    </div>
                  </div>
                );
              },
            },
            {
              key: "tipo",
              label: "Tipo / Plan",
              render: (s) => (
                <div>
                  <span style={{ fontWeight: 500 }}>{s.tipo}</span>
                  {s.planNombre && <div style={{ fontSize: 11, color: "var(--sage)" }}>{s.planNombre}</div>}
                </div>
              ),
            },
            {
              key: "poliza",
              label: "Póliza / Carnet",
              mono: true,
              render: (s) => (
                <div>
                  <div>{s.numeroAfiliado || s.numeroPoliza || "—"}</div>
                  {s.nss && <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>NSS: {s.nss}</div>}
                </div>
              ),
            },
            {
              key: "prima",
              label: "Prima",
              align: "right",
              mono: true,
              render: (s) => {
                const res = resumenCuotasSeguro(s);
                if (res) {
                  return (
                    <div>
                      <div style={{ fontWeight: 600 }}>{formatMoney(s.planCuotas?.montoCuota)}</div>
                      <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                        {res.pagadasCount}/{res.total} cuotas
                      </div>
                    </div>
                  );
                }
                return s.primaMonto != null ? (
                  <div>
                    <div style={{ fontWeight: 600 }}>{formatMoney(s.primaMonto)}</div>
                    <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>{s.primaFrecuencia}</div>
                  </div>
                ) : (
                  "—"
                );
              },
            },
            {
              key: "vigencia",
              label: "Vigencia",
              mono: true,
              render: (s) => {
                const dias = diasHasta(s.fechaVencimiento);
                return (
                  <div>
                    <div>{s.fechaVencimiento ? formatDateDisplay(s.fechaVencimiento) : "—"}</div>
                    {s.estado === "Activo" && dias != null && (
                      <div style={{ fontSize: 10.5, color: dias <= (s.diasAviso ?? 15) ? "var(--stamp)" : "var(--ink-soft)" }}>
                        {dias < 0 ? "Vencido" : `en ${dias}d`}
                      </div>
                    )}
                  </div>
                );
              },
            },
            {
              key: "estado",
              label: "Estado",
              align: "center",
              render: (s) => <EstadoBadge estado={s.estado} onChange={(estado) => updateSeguroEstado(s.id, estado)} />,
            },
          ]}
          extraActions={(s) => {
            const tieneFotoCarnet = Boolean(s.carnetFotoFrente || s.carnetFotoReverso);
            const res = resumenCuotasSeguro(s);
            if (!tieneFotoCarnet && s.tipo !== "Salud" && !res) return null;
            return (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                {res && (
                  <button
                    type="button"
                    onClick={() => setCuotasAbiertoId((prev) => (prev === s.id ? null : s.id))}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "5px 9px",
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 6,
                      border: `1px solid ${res.cuotaPendienteCarnet ? "#c48a20" : "var(--line)"}`,
                      background:
                        cuotasAbiertoId === s.id
                          ? "var(--sage-bg)"
                          : res.cuotaPendienteCarnet
                            ? "var(--amber-bg)"
                            : "var(--card)",
                      color:
                        cuotasAbiertoId === s.id
                          ? "var(--sage)"
                          : res.cuotaPendienteCarnet
                            ? "var(--amber)"
                            : "var(--ink)",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <Layers size={12} />
                    Cuotas {res.pagadasCount}/{res.total}
                  </button>
                )}
                {tieneFotoCarnet && (
                  <button
                    type="button"
                    onClick={() => setCarnetFotoModalSeguro(s)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "5px 9px",
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 6,
                      border: "1px solid var(--sage)",
                      background: "var(--sage-bg)",
                      color: "var(--sage)",
                      cursor: "pointer",
                    }}
                  >
                    <ImageIcon size={12} />
                    Carnet
                  </button>
                )}
                {s.tipo === "Salud" && (
                  <button
                    type="button"
                    onClick={() => setCarnetAbiertoId((prev) => (prev === s.id ? null : s.id))}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "5px 9px",
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 6,
                      border: "1px solid var(--line)",
                      background: carnetAbiertoId === s.id ? "var(--sage-bg)" : "var(--card)",
                      color: carnetAbiertoId === s.id ? "var(--sage)" : "var(--ink)",
                      cursor: "pointer",
                    }}
                  >
                    <CreditCard size={12} />
                    {carnetAbiertoId === s.id ? "Ocultar" : "Plástico"}
                  </button>
                )}
              </div>
            );
          }}
          onEdit={(s) => startEdit(s)}
          onDelete={async (s) => {
            if (await confirm("¿Eliminar este seguro?")) deleteSeguro(s.id);
          }}
          isRowExpanded={(s) => editingId === s.id || carnetAbiertoId === s.id || cuotasAbiertoId === s.id}
          renderExpandedRow={(s) =>
            editingId === s.id ? (
              renderForm(editForm, setEditForm, saveEdit, editSaving, editError, cancelEdit, true)
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {cuotasAbiertoId === s.id && renderPlanCuotasPanel(s)}
                {carnetAbiertoId === s.id && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, alignItems: "center" }}>
                    <SeguroSaludCard seguro={s} interactive />
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 12 }}>
                      <Field label="ARS" value={s.arsNombre || s.entidadName || "—"} />
                      <Field label="Plan" value={s.planNombre || "—"} />
                      <Field label="No. Afiliado / Carnet" value={s.numeroAfiliado || "—"} />
                      <Field label="NSS" value={s.nss || "—"} />
                      <Field label="Tel. autorizaciones" value={s.telefonoAutorizaciones || "—"} />
                      {s.dependientes && <Field label="Dependientes" value={s.dependientes} />}
                    </div>
                  </div>
                )}
              </div>
            )
          }
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {seguros.map((s) => {
            const isEditing = editingId === s.id;
            if (isEditing) {
              return <div key={s.id}>{renderForm(editForm, setEditForm, saveEdit, editSaving, editError, cancelEdit, true)}</div>;
            }

            const Icon = TIPO_ICONS[s.tipo] || Shield;
            const dias = diasHasta(s.fechaVencimiento);
            let etiqueta = null;
            if (s.estado === "Activo" && dias != null) {
              if (dias < 0) etiqueta = { text: "Vencido", color: "var(--stamp)", bg: "var(--stamp-bg)" };
              else if (dias <= (s.diasAviso ?? 15)) etiqueta = { text: `Vence en ${dias}d`, color: "var(--stamp)", bg: "var(--stamp-bg)" };
              else etiqueta = { text: `Vence en ${dias}d`, color: "var(--ink-soft)", bg: "var(--line-soft)" };
            }

            const esSalud = s.tipo === "Salud";

            return (
              <div key={s.id} data-record-id={s.id} style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "14px 16px" }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0 }}>
                    <div style={{ width: 30, height: 30, borderRadius: "50%", background: "var(--sage-bg)", color: "var(--sage)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <Icon size={14} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>{s.nombre}</span>
                        <EstadoBadge estado={s.estado} onChange={(estado) => updateSeguroEstado(s.id, estado)} />
                        {etiqueta && (
                          <span className="despensa-mono" style={{ fontSize: 10.5, fontWeight: 600, color: etiqueta.color }}>
                            · {etiqueta.text}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2, display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <span>{s.tipo}</span>
                        {s.arsNombre && <span>· {s.arsNombre}</span>}
                        {s.planNombre && <span>· {s.planNombre}</span>}
                        {s.entidadName && (
                          <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                            <Landmark size={11} /> {s.entidadName}
                          </span>
                        )}
                        {s.activoNombre && <span>· {s.activoNombre}</span>}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 2, flexShrink: 0 }}>
                    <button
                      onClick={() => startEdit(s)}
                      title="Editar"
                      style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", color: "var(--ink-soft)", border: "none", borderRadius: 6, cursor: "pointer" }}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={async () => {
                        if (await confirm("¿Eliminar este seguro?")) deleteSeguro(s.id);
                      }}
                      title="Eliminar"
                      style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", color: "var(--stamp)", border: "none", borderRadius: 6, cursor: "pointer" }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {esSalud ? (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, alignItems: "center" }}>
                    <SeguroSaludCard seguro={s} interactive />
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 12 }}>
                      <Field label="ARS" value={s.arsNombre || s.entidadName || "—"} />
                      <Field label="Plan" value={s.planNombre || "—"} />
                      <Field label="No. Afiliado / Carnet" value={s.numeroAfiliado || "—"} />
                      <Field label="NSS" value={s.nss || "—"} />
                      <Field label="No. de póliza" value={s.numeroPoliza || "—"} />
                      <Field label="Prima" value={s.primaMonto != null ? `${formatMoney(s.primaMonto)} / ${s.primaFrecuencia}` : "—"} />
                      <Field
                        label="Vigencia"
                        value={
                          s.fechaInicio || s.fechaVencimiento ? (
                            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              <Calendar size={11} /> {formatDateDisplay(s.fechaInicio) || "—"} - {formatDateDisplay(s.fechaVencimiento) || "—"}
                            </span>
                          ) : (
                            "—"
                          )
                        }
                      />
                      {s.dependientes && <Field label="Dependientes" value={s.dependientes} />}
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                    {(s.carnetFotoFrente || s.carnetFotoReverso) && (
                      <button
                        type="button"
                        onClick={() => setCarnetFotoModalSeguro(s)}
                        title="Toca para ver el carnet en grande"
                        style={{
                          width: 118,
                          aspectRatio: "1.586 / 1",
                          borderRadius: 9,
                          overflow: "hidden",
                          border: "1px solid var(--line)",
                          padding: 0,
                          background: "#0f172a",
                          cursor: "pointer",
                          flexShrink: 0,
                          position: "relative",
                        }}
                      >
                        <img
                          src={s.carnetFotoFrente || s.carnetFotoReverso}
                          alt={`Carnet ${s.nombre}`}
                          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                        />
                      </button>
                    )}
                    <div style={{ flex: 1, minWidth: 200, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(100px, 1fr))", gap: 10 }}>
                      <Field label="No. de póliza" value={s.numeroPoliza || "—"} />
                      <Field label="Prima" value={s.primaMonto != null ? `${formatMoney(s.primaMonto)} / ${s.primaFrecuencia}` : "—"} />
                      <Field
                        label="Vigencia"
                        value={
                          s.fechaInicio || s.fechaVencimiento ? (
                            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              <Calendar size={11} /> {formatDateDisplay(s.fechaInicio) || "—"} - {formatDateDisplay(s.fechaVencimiento) || "—"}
                            </span>
                          ) : (
                            "—"
                          )
                        }
                      />
                    </div>
                  </div>
                )}

                {renderPlanCuotasPanel(s)}

                <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {(s.carnetFotoFrente || s.carnetFotoReverso) && (
                    <button
                      type="button"
                      onClick={() => setCarnetFotoModalSeguro(s)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "5px 10px",
                        borderRadius: 7,
                        border: "1px solid var(--sage)",
                        background: "var(--sage-bg)",
                        color: "var(--sage)",
                        fontSize: 11.5,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <ImageIcon size={13} />
                      Ver foto del carnet
                    </button>
                  )}
                  {s.planCuotas?.activo && s.planCuotas?.renuevaCarnetPorCuota && (
                    <button
                      type="button"
                      onClick={() => setRenovarCarnetSeguro(s)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "5px 10px",
                        borderRadius: 7,
                        border: "1px solid var(--line)",
                        background: "var(--paper)",
                        color: "var(--ink)",
                        fontSize: 11.5,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <Upload size={12} />
                      Actualizar carnet del email
                    </button>
                  )}
                </div>

                {s.notas && <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 10, borderTop: "1px solid var(--line-soft)", paddingTop: 8 }}>{s.notas}</div>}
              </div>
            );
          })}
        </div>
      )}

      {carnetFotoModalSeguro && (
        <SeguroCarnetFotoModal
          seguro={carnetFotoModalSeguro}
          onClose={() => setCarnetFotoModalSeguro(null)}
        />
      )}

      {renovarCarnetSeguro && (
        <RenovarCarnetEmailModal
          seguro={renovarCarnetSeguro}
          saving={renovandoCarnet}
          onClose={() => setRenovarCarnetSeguro(null)}
          onSave={handleGuardarCarnetRenovado}
        />
      )}

      <GmailPagosSyncModal
        open={showGmailSync}
        onClose={() => setShowGmailSync(false)}
        contratos={contratos}
        seguros={seguros}
        movimientos={movimientos}
        tarjetas={tarjetas}
        diasCobro={diasCobro}
      />
    </div>
  );
}

function Field({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: 10, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>{label}</div>
      <div className="despensa-mono" style={{ fontSize: 12.5, marginTop: 2 }}>{value}</div>
    </div>
  );
}

function EstadoBadge({ estado, onChange }) {
  const colors = {
    Activo: { bg: "var(--sage-bg)", color: "var(--sage)" },
    Vencido: { bg: "var(--stamp-bg)", color: "var(--stamp)" },
    Cancelado: { bg: "var(--line-soft)", color: "var(--ink-soft)" },
  };
  const c = colors[estado] || colors.Activo;
  return (
    <select
      value={estado}
      onChange={(e) => onChange(e.target.value)}
      style={{ fontSize: 10.5, fontWeight: 500, padding: "2px 6px", borderRadius: 20, border: "none", background: c.bg, color: c.color, cursor: "pointer" }}
    >
      {ESTADOS.map((e) => (
        <option key={e} value={e}>{e}</option>
      ))}
    </select>
  );
}
