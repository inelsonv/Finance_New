import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Gift,
  Plus,
  ExternalLink,
  Pencil,
  Trash2,
  Camera,
  Check,
  X,
  Search,
  Cake,
  CalendarDays,
  Wallet,
  User,
  AlertCircle,
  Truck,
  Package,
  ArrowRight,
  Receipt,
  CheckCircle2,
} from "lucide-react";
import {
  addRegalo,
  updateRegalo,
  deleteRegalo,
  uploadRegaloImagen,
  ajustarPresupuestoRegalos,
  ensureCategoriaRegalos,
  addMovimiento,
} from "../lib/db";
import {
  CATEGORIA_REGALOS_NOMBRE,
  OCASIONES_REGALO,
  MESES_CAP_ES,
  TARIFA_FIGIBOX_REGALO_DEFAULT,
  MARGEN_PRESUPUESTO_REGALO_DEFAULT,
  OPCIONES_MARGEN_REGALO,
  esContactoPersonaFisica,
  formatearCumpleanosCorto,
  formatearFechaRegalo,
  calcularFechaOcasion,
  calcularPeriodoPresupuestoRegalo,
  esPeriodoPosterior,
  etiquetaDiasRestantes,
  diasHastaFecha,
  calcularEnvioRegaloUSD,
  calcularTotalRegaloUSD,
  calcularTotalRegaloDOP,
  proximosCumpleanosDeContactos,
  hoyLocalISO,
} from "../lib/listaRegalos";
import { confirm } from "../lib/confirm";
import ProductoImagen from "./ProductoImagen.jsx";

function fmtDOP(n) {
  const v = Math.round(Number(n) || 0);
  return `RD$ ${v.toLocaleString("es-DO")}`;
}

function fmtUSD(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return `US$ ${v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function emptyForm() {
  return {
    producto: "",
    contactoId: "",
    contactoNombre: "",
    contactoParentesco: "",
    ocasion: "Cumpleaños",
    fechaEvento: "",
    moneda: "DOP",
    precioDOP: "",
    precioOfertaUSD: "",
    pesoLb: "",
    tarifaFigiBox: String(TARIFA_FIGIBOX_REGALO_DEFAULT),
    envioEstimadoUSD: "",
    enlace: "",
    imagenUrl: "",
    notas: "",
    incluirEnPresupuesto: true,
    margenDiasPresupuesto: MARGEN_PRESUPUESTO_REGALO_DEFAULT,
  };
}

function periodoTexto(periodo) {
  if (!periodo?.year || !periodo?.month || !periodo?.quincena) return "";
  const mesNombre = MESES_CAP_ES[periodo.month - 1] || `Mes ${periodo.month}`;
  return `${mesNombre} ${periodo.year} · ${periodo.quincena}`;
}

export default function ListaRegalos({
  regalos = [],
  contactos = [],
  categoriasGasto = [],
  diasCobro = null,
  tipoCambio = null,
  cuentas = [],
  onNavigate,
}) {
  const tasaUSD = useMemo(() => (tipoCambio && Number(tipoCambio) > 0 ? Number(tipoCambio) : 60), [tipoCambio]);

  const [filtroEstado, setFiltroEstado] = useState("todos");
  const [filtroContacto, setFiltroContacto] = useState("todos");
  const [filtroOcasion, setFiltroOcasion] = useState("todas");
  const [busqueda, setBusqueda] = useState("");
  const [mensaje, setMensaje] = useState(null);
  const [errorGlobal, setErrorGlobal] = useState(null);
  const [busyId, setBusyId] = useState(null);

  // Modal Agregar / Editar
  const [showFormModal, setShowFormModal] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [fotoFile, setFotoFile] = useState(null);
  const [fotoPreview, setFotoPreview] = useState(null);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState(null);

  // Subida rápida de foto
  const [subiendoFotoId, setSubiendoFotoId] = useState(null);
  const quickPhotoRef = useRef(null);
  const quickPhotoTargetRef = useRef(null);

  // Modal Registrar gasto rápido
  const [gastoItem, setGastoItem] = useState(null);
  const [gastoCuentaId, setGastoCuentaId] = useState("");
  const [gastoFecha, setGastoFecha] = useState(() => hoyLocalISO());
  const [gastoSaving, setGastoSaving] = useState(false);
  const [gastoError, setGastoError] = useState(null);

  useEffect(() => {
    return () => {
      if (fotoPreview && fotoPreview.startsWith("blob:")) {
        URL.revokeObjectURL(fotoPreview);
      }
    };
  }, [fotoPreview]);

  const personasFisicas = useMemo(
    () => (contactos || []).filter((c) => esContactoPersonaFisica(c)).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "")),
    [contactos]
  );

  const otrosContactos = useMemo(
    () => (contactos || []).filter((c) => !esContactoPersonaFisica(c)).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "")),
    [contactos]
  );

  const todosLosContactos = useMemo(
    () => [...personasFisicas, ...otrosContactos],
    [personasFisicas, otrosContactos]
  );

  const cumpleanosProximos = useMemo(() => proximosCumpleanosDeContactos(contactos, 5), [contactos]);

  const tieneCategoriaRegalos = useMemo(
    () => (categoriasGasto || []).some((c) => (c.nombre || "").trim().toLowerCase() === "regalos"),
    [categoriasGasto]
  );

  const itemsConCalculos = useMemo(() => {
    return (regalos || []).map((item) => {
      const totalDOP = calcularTotalRegaloDOP(item, tasaUSD);
      const totalUSD = item.moneda === "USD" ? calcularTotalRegaloUSD(item) : 0;
      const margenDias = Number(item.margenDiasPresupuesto) > 0 ? Number(item.margenDiasPresupuesto) : MARGEN_PRESUPUESTO_REGALO_DEFAULT;
      const periodoPrevisto = item.fechaEvento ? calcularPeriodoPresupuestoRegalo(item.fechaEvento, diasCobro, margenDias) : null;
      const periodoActualGuardado =
        item.presupuestado && item.presupuestoYear && item.presupuestoMonth && item.presupuestoQuincena
          ? { year: item.presupuestoYear, month: item.presupuestoMonth, quincena: item.presupuestoQuincena }
          : null;
      const necesitaAnticipar = Boolean(
        periodoActualGuardado && periodoPrevisto && esPeriodoPosterior(periodoActualGuardado, periodoPrevisto)
      );
      const dias = diasHastaFecha(item.fechaEvento);
      const etiquetaTiempo = etiquetaDiasRestantes(item.fechaEvento);
      const contactoObj = item.contactoId ? (contactos || []).find((c) => c.id === item.contactoId) : null;
      return {
        ...item,
        totalDOP,
        totalUSD,
        margenDias,
        periodoPrevisto,
        necesitaAnticipar,
        dias,
        etiquetaTiempo,
        contactoObj,
      };
    });
  }, [regalos, tasaUSD, diasCobro, contactos]);

  const resumen = useMemo(() => {
    const planificados = itemsConCalculos.filter((i) => i.estado === "planificado");
    const compradosOEntregados = itemsConCalculos.filter((i) => i.estado === "comprado" || i.estado === "entregado");
    const presupuestados = itemsConCalculos.filter((i) => i.presupuestado);
    const totalPlanificadoDOP = planificados.reduce((s, i) => s + i.totalDOP, 0);
    const totalPresupuestadoDOP = presupuestados.reduce((s, i) => s + (Number(i.presupuestoMontoDOP) || i.totalDOP), 0);
    const proximo = planificados
      .filter((i) => i.fechaEvento && i.dias !== null && i.dias >= 0)
      .sort((a, b) => a.dias - b.dias)[0] || null;
    return {
      total: itemsConCalculos.length,
      planificados: planificados.length,
      compradosOEntregados: compradosOEntregados.length,
      enPresupuesto: presupuestados.length,
      totalPlanificadoDOP,
      totalPresupuestadoDOP,
      proximo,
    };
  }, [itemsConCalculos]);

  const personasEnRegalos = useMemo(() => {
    const map = new Map();
    for (const r of itemsConCalculos) {
      const key = r.contactoId || (r.contactoNombre ? `nombre:${r.contactoNombre}` : null);
      if (key && !map.has(key)) {
        const nombre = r.contactoObj?.nombre || r.contactoNombre || "Sin nombre";
        const parentesco = r.contactoObj?.parentesco || r.contactoParentesco || "";
        map.set(key, parentesco ? `${nombre} (${parentesco})` : nombre);
      }
    }
    return Array.from(map.entries()).map(([key, nombre]) => ({ key, nombre }));
  }, [itemsConCalculos]);

  const itemsFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return itemsConCalculos.filter((item) => {
      if (filtroEstado === "planificado" && item.estado !== "planificado") return false;
      if (filtroEstado === "presupuestado" && !item.presupuestado) return false;
      if (filtroEstado === "comprado" && item.estado !== "comprado") return false;
      if (filtroEstado === "entregado" && item.estado !== "entregado") return false;
      if (filtroContacto !== "todos") {
        const key = item.contactoId || (item.contactoNombre ? `nombre:${item.contactoNombre}` : "");
        if (key !== filtroContacto) return false;
      }
      if (filtroOcasion !== "todas" && item.ocasion !== filtroOcasion) return false;
      if (q) {
        const parentesco = item.contactoObj?.parentesco || item.contactoParentesco || "";
        const hay = `${item.producto || ""} ${item.contactoNombre || ""} ${parentesco} ${item.ocasion || ""} ${item.notas || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [itemsConCalculos, filtroEstado, filtroContacto, filtroOcasion, busqueda]);

  const periodoPreviewForm = useMemo(
    () =>
      form.fechaEvento
        ? calcularPeriodoPresupuestoRegalo(form.fechaEvento, diasCobro, form.margenDiasPresupuesto)
        : null,
    [form.fechaEvento, diasCobro, form.margenDiasPresupuesto]
  );

  const regalosPorAnticipar = useMemo(
    () => itemsConCalculos.filter((it) => it.necesitaAnticipar),
    [itemsConCalculos]
  );

  const contactosSugeridosOcasion = useMemo(() => {
    if (form.ocasion === "Día de las Madres") {
      return todosLosContactos.filter((c) => (c.parentesco || "").toLowerCase() === "madre");
    }
    if (form.ocasion === "Día de los Padres") {
      return todosLosContactos.filter((c) => (c.parentesco || "").toLowerCase() === "padre");
    }
    return [];
  }, [form.ocasion, todosLosContactos]);

  const totalPreviewFormDOP = useMemo(() => {
    if (form.moneda === "USD") {
      return calcularTotalRegaloDOP(
        {
          moneda: "USD",
          precioOfertaUSD: Number(form.precioOfertaUSD) || 0,
          pesoLb: Number(form.pesoLb) || 0,
          tarifaFigiBox: Number(form.tarifaFigiBox) || TARIFA_FIGIBOX_REGALO_DEFAULT,
          envioEstimadoUSD:
            form.envioEstimadoUSD !== "" && Number.isFinite(Number(form.envioEstimadoUSD))
              ? Number(form.envioEstimadoUSD)
              : null,
        },
        tasaUSD
      );
    }
    return Math.round(Math.max(Number(form.precioDOP) || 0, 0));
  }, [form, tasaUSD]);

  const mostrarAviso = (txt) => {
    setMensaje(txt);
    setErrorGlobal(null);
    setTimeout(() => setMensaje((prev) => (prev === txt ? null : prev)), 5000);
  };

  const abrirNuevo = (preset = null) => {
    setEditItem(null);
    const base = emptyForm();
    if (preset?.contacto) {
      base.contactoId = preset.contacto.id;
      base.contactoNombre = preset.contacto.nombre || "";
      base.contactoParentesco = preset.contacto.parentesco || "";
    }
    if (preset?.ocasion) base.ocasion = preset.ocasion;
    if (preset?.fechaEvento) {
      base.fechaEvento = preset.fechaEvento;
    } else if (base.ocasion) {
      base.fechaEvento = calcularFechaOcasion(base.ocasion, preset?.contacto || null);
    }
    setForm(base);
    setFotoFile(null);
    setFotoPreview(null);
    setFormError(null);
    setShowFormModal(true);
  };

  const abrirEditar = (item) => {
    setEditItem(item);
    setForm({
      producto: item.producto || "",
      contactoId: item.contactoId || "",
      contactoNombre: item.contactoObj?.nombre || item.contactoNombre || "",
      contactoParentesco: item.contactoObj?.parentesco || item.contactoParentesco || "",
      ocasion: item.ocasion || "Cumpleaños",
      fechaEvento: item.fechaEvento || "",
      moneda: item.moneda === "USD" ? "USD" : "DOP",
      precioDOP: item.precioDOP > 0 ? String(item.precioDOP) : "",
      precioOfertaUSD: item.precioOfertaUSD > 0 ? String(item.precioOfertaUSD) : "",
      pesoLb: item.pesoLb > 0 ? String(item.pesoLb) : "",
      tarifaFigiBox: String(item.tarifaFigiBox || TARIFA_FIGIBOX_REGALO_DEFAULT),
      envioEstimadoUSD: item.envioEstimadoUSD != null && item.envioEstimadoUSD !== 0 ? String(item.envioEstimadoUSD) : "",
      enlace: item.enlace || "",
      imagenUrl: item.imagenUrl || "",
      notas: item.notas || "",
      incluirEnPresupuesto: Boolean(item.presupuestado),
      margenDiasPresupuesto:
        Number(item.margenDiasPresupuesto) > 0 ? Number(item.margenDiasPresupuesto) : MARGEN_PRESUPUESTO_REGALO_DEFAULT,
    });
    setFotoFile(null);
    setFotoPreview(item.imagenUrl || null);
    setFormError(null);
    setShowFormModal(true);
  };

  const handleSeleccionContacto = (contactoId) => {
    const c = todosLosContactos.find((p) => p.id === contactoId) || null;
    setForm((prev) => {
      const next = {
        ...prev,
        contactoId,
        contactoNombre: c ? c.nombre : "",
        contactoParentesco: c ? (c.parentesco || "") : "",
      };
      if (next.ocasion === "Cumpleaños" && c?.cumpleanos) {
        next.fechaEvento = calcularFechaOcasion("Cumpleaños", c);
      }
      return next;
    });
  };

  const handleSeleccionOcasion = (ocasion) => {
    const c = todosLosContactos.find((p) => p.id === form.contactoId) || null;
    const autoFecha = calcularFechaOcasion(ocasion, c);
    setForm((prev) => ({
      ...prev,
      ocasion,
      fechaEvento: autoFecha || prev.fechaEvento,
    }));
  };

  const actualizarPesoOTarifa = (campo, valor) => {
    setForm((prev) => {
      const next = { ...prev, [campo]: valor };
      const p = Number(next.pesoLb);
      const t = Number(next.tarifaFigiBox) || TARIFA_FIGIBOX_REGALO_DEFAULT;
      if (Number.isFinite(p) && p > 0) {
        next.envioEstimadoUSD = String(calcularEnvioRegaloUSD(p, t));
      }
      return next;
    });
  };

  const handleSeleccionFotoModal = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fotoPreview && fotoPreview.startsWith("blob:")) URL.revokeObjectURL(fotoPreview);
    setFotoFile(file);
    setFotoPreview(URL.createObjectURL(file));
    e.target.value = "";
  };

  const handleGuardarForm = async (e) => {
    e.preventDefault();
    const producto = form.producto.trim();
    if (!producto) {
      setFormError("Escribe qué regalo deseas planificar.");
      return;
    }
    const contactoObj = todosLosContactos.find((p) => p.id === form.contactoId) || null;
    const contactoNombre = (contactoObj?.nombre || form.contactoNombre || "").trim();
    const contactoParentesco = (contactoObj?.parentesco || (contactoObj ? "" : form.contactoParentesco) || "").trim();
    if (!contactoNombre) {
      setFormError("Selecciona a qué contacto va dirigido el regalo.");
      return;
    }
    if (form.incluirEnPresupuesto && !form.fechaEvento) {
      setFormError("Indica la fecha del regalo para poder ubicarlo en el presupuesto.");
      return;
    }

    const moneda = form.moneda === "USD" ? "USD" : "DOP";
    const precioDOP = moneda === "DOP" ? Math.max(Number(form.precioDOP) || 0, 0) : 0;
    const precioOfertaUSD = moneda === "USD" ? Math.max(Number(form.precioOfertaUSD) || 0, 0) : 0;
    const pesoLb = moneda === "USD" ? Math.max(Number(form.pesoLb) || 0, 0) : 0;
    const tarifaFigiBox = Number(form.tarifaFigiBox) > 0 ? Number(form.tarifaFigiBox) : TARIFA_FIGIBOX_REGALO_DEFAULT;
    const envioEstimadoUSD =
      moneda === "USD"
        ? form.envioEstimadoUSD !== "" && Number.isFinite(Number(form.envioEstimadoUSD))
          ? Math.max(Number(form.envioEstimadoUSD), 0)
          : calcularEnvioRegaloUSD(pesoLb, tarifaFigiBox)
        : 0;

    const totalDOP = moneda === "USD" ? Math.round((precioOfertaUSD + envioEstimadoUSD) * tasaUSD) : Math.round(precioDOP);
    const deseaPresupuestar = Boolean(form.incluirEnPresupuesto && form.fechaEvento && totalDOP > 0);
    const margenDias = Number(form.margenDiasPresupuesto) > 0 ? Number(form.margenDiasPresupuesto) : MARGEN_PRESUPUESTO_REGALO_DEFAULT;
    const periodoNuevo = deseaPresupuestar ? calcularPeriodoPresupuestoRegalo(form.fechaEvento, diasCobro, margenDias) : null;

    setSavingForm(true);
    setFormError(null);
    try {
      // Si estaba presupuestado anteriormente, revertir el monto anterior si cambió periodo o monto o se desactivó
      let catFinal = CATEGORIA_REGALOS_NOMBRE;
      const estabaPresupuestado = Boolean(editItem?.presupuestado && editItem?.presupuestoYear && editItem?.presupuestoMonth && editItem?.presupuestoQuincena);
      const oldMonto = estabaPresupuestado ? Number(editItem.presupuestoMontoDOP) || 0 : 0;
      const oldCat = editItem?.presupuestoCategoria || CATEGORIA_REGALOS_NOMBRE;

      const mismoPeriodo =
        estabaPresupuestado &&
        deseaPresupuestar &&
        Number(editItem.presupuestoYear) === Number(periodoNuevo.year) &&
        Number(editItem.presupuestoMonth) === Number(periodoNuevo.month) &&
        editItem.presupuestoQuincena === periodoNuevo.quincena;

      if (mismoPeriodo) {
        const diff = totalDOP - oldMonto;
        if (diff !== 0) {
          const res = await ajustarPresupuestoRegalos({
            year: periodoNuevo.year,
            month: periodoNuevo.month,
            quincena: periodoNuevo.quincena,
            delta: diff,
            categoria: oldCat,
          });
          if (res?.categoria) catFinal = res.categoria;
        } else {
          catFinal = oldCat;
        }
      } else {
        if (estabaPresupuestado && oldMonto > 0) {
          await ajustarPresupuestoRegalos({
            year: editItem.presupuestoYear,
            month: editItem.presupuestoMonth,
            quincena: editItem.presupuestoQuincena,
            delta: -oldMonto,
            categoria: oldCat,
          });
        }
        if (deseaPresupuestar && periodoNuevo) {
          const res = await ajustarPresupuestoRegalos({
            year: periodoNuevo.year,
            month: periodoNuevo.month,
            quincena: periodoNuevo.quincena,
            delta: totalDOP,
            categoria: CATEGORIA_REGALOS_NOMBRE,
          });
          if (res?.categoria) catFinal = res.categoria;
        }
      }

      const payload = {
        producto,
        contactoId: contactoObj?.id || form.contactoId || null,
        contactoNombre,
        contactoParentesco,
        ocasion: form.ocasion || "Cumpleaños",
        fechaEvento: form.fechaEvento || "",
        moneda,
        precioDOP,
        precioOfertaUSD,
        pesoLb,
        tarifaFigiBox,
        envioEstimadoUSD,
        enlace: form.enlace.trim(),
        imagenUrl: form.imagenUrl.trim(),
        notas: form.notas.trim(),
        presupuestado: deseaPresupuestar,
        presupuestoMontoDOP: deseaPresupuestar ? totalDOP : 0,
        presupuestoYear: deseaPresupuestar ? periodoNuevo.year : null,
        presupuestoMonth: deseaPresupuestar ? periodoNuevo.month : null,
        presupuestoQuincena: deseaPresupuestar ? periodoNuevo.quincena : null,
        presupuestoCategoria: catFinal,
        margenDiasPresupuesto: margenDias,
      };

      let targetId = editItem?.id;
      if (targetId) {
        await updateRegalo(targetId, payload);
      } else {
        targetId = await addRegalo({ ...payload, estado: "planificado" });
      }
      if (fotoFile && targetId) {
        await uploadRegaloImagen(targetId, fotoFile);
      }
      setShowFormModal(false);
      mostrarAviso(
        deseaPresupuestar
          ? `Regalo guardado y agregado a "${catFinal}" (${periodoTexto(periodoNuevo)} · ${fmtDOP(totalDOP)}).`
          : editItem
            ? "Regalo actualizado."
            : "Regalo agregado a tu lista."
      );
    } catch (err) {
      setFormError(err?.message || String(err));
    } finally {
      setSavingForm(false);
    }
  };

  const handleTogglePresupuesto = async (item) => {
    setBusyId(item.id);
    setErrorGlobal(null);
    try {
      if (item.presupuestado) {
        const ok = await confirm(`¿Quitar "${item.producto}" del presupuesto de ${periodoTexto({ year: item.presupuestoYear, month: item.presupuestoMonth, quincena: item.presupuestoQuincena })}?`, { confirmText: "Quitar" });
        if (!ok) return;
        await ajustarPresupuestoRegalos({
          year: item.presupuestoYear,
          month: item.presupuestoMonth,
          quincena: item.presupuestoQuincena,
          delta: -(Number(item.presupuestoMontoDOP) || 0),
          categoria: item.presupuestoCategoria || CATEGORIA_REGALOS_NOMBRE,
        });
        await updateRegalo(item.id, {
          presupuestado: false,
          presupuestoMontoDOP: 0,
          presupuestoYear: null,
          presupuestoMonth: null,
          presupuestoQuincena: null,
        });
        mostrarAviso("Regalo quitado del presupuesto.");
      } else {
        if (!item.fechaEvento) {
          setErrorGlobal("Asigna una fecha al regalo (Editar) antes de incluirlo en el presupuesto.");
          return;
        }
        const monto = item.totalDOP;
        if (monto <= 0) {
          setErrorGlobal("Agrega un monto estimado al regalo (Editar) antes de incluirlo en el presupuesto.");
          return;
        }
        const margen = Number(item.margenDiasPresupuesto) > 0 ? Number(item.margenDiasPresupuesto) : MARGEN_PRESUPUESTO_REGALO_DEFAULT;
        const periodo = calcularPeriodoPresupuestoRegalo(item.fechaEvento, diasCobro, margen);
        const res = await ajustarPresupuestoRegalos({
          year: periodo.year,
          month: periodo.month,
          quincena: periodo.quincena,
          delta: monto,
          categoria: CATEGORIA_REGALOS_NOMBRE,
        });
        const catFinal = res?.categoria || CATEGORIA_REGALOS_NOMBRE;
        await updateRegalo(item.id, {
          presupuestado: true,
          presupuestoMontoDOP: monto,
          presupuestoYear: periodo.year,
          presupuestoMonth: periodo.month,
          presupuestoQuincena: periodo.quincena,
          presupuestoCategoria: catFinal,
          margenDiasPresupuesto: margen,
        });
        mostrarAviso(`Agregado a "${catFinal}" en ${periodoTexto(periodo)} (${margen} días antes · ${fmtDOP(monto)}).`);
      }
    } catch (err) {
      setErrorGlobal(err?.message || "No se pudo actualizar el presupuesto.");
    } finally {
      setBusyId(null);
    }
  };

  const handleAnticiparRegalo = async (item) => {
    if (!item?.periodoPrevisto || !item?.presupuestado) return;
    setBusyId(item.id);
    setErrorGlobal(null);
    try {
      const monto = Number(item.presupuestoMontoDOP) || item.totalDOP;
      const oldCat = item.presupuestoCategoria || CATEGORIA_REGALOS_NOMBRE;
      await ajustarPresupuestoRegalos({
        year: item.presupuestoYear,
        month: item.presupuestoMonth,
        quincena: item.presupuestoQuincena,
        delta: -monto,
        categoria: oldCat,
      });
      const res = await ajustarPresupuestoRegalos({
        year: item.periodoPrevisto.year,
        month: item.periodoPrevisto.month,
        quincena: item.periodoPrevisto.quincena,
        delta: monto,
        categoria: CATEGORIA_REGALOS_NOMBRE,
      });
      await updateRegalo(item.id, {
        presupuestoYear: item.periodoPrevisto.year,
        presupuestoMonth: item.periodoPrevisto.month,
        presupuestoQuincena: item.periodoPrevisto.quincena,
        presupuestoCategoria: res?.categoria || CATEGORIA_REGALOS_NOMBRE,
        margenDiasPresupuesto: item.margenDias || MARGEN_PRESUPUESTO_REGALO_DEFAULT,
      });
      mostrarAviso(`"${item.producto}" movido a ${periodoTexto(item.periodoPrevisto)} (${item.margenDias} días antes).`);
    } catch (err) {
      setErrorGlobal(err?.message || "No se pudo reajustar la quincena.");
    } finally {
      setBusyId(null);
    }
  };

  const handleAnticiparTodos = async () => {
    if (regalosPorAnticipar.length === 0) return;
    const ok = await confirm(
      `¿Mover ${regalosPorAnticipar.length} regalo(s) presupuestado(s) a una quincena con al menos 30 días de anticipación?`,
      { confirmText: "Reajustar todos" }
    );
    if (!ok) return;
    setBusyId("bulk-anticipar");
    try {
      for (const item of regalosPorAnticipar) {
        const monto = Number(item.presupuestoMontoDOP) || item.totalDOP;
        const oldCat = item.presupuestoCategoria || CATEGORIA_REGALOS_NOMBRE;
        await ajustarPresupuestoRegalos({
          year: item.presupuestoYear,
          month: item.presupuestoMonth,
          quincena: item.presupuestoQuincena,
          delta: -monto,
          categoria: oldCat,
        });
        const res = await ajustarPresupuestoRegalos({
          year: item.periodoPrevisto.year,
          month: item.periodoPrevisto.month,
          quincena: item.periodoPrevisto.quincena,
          delta: monto,
          categoria: CATEGORIA_REGALOS_NOMBRE,
        });
        await updateRegalo(item.id, {
          presupuestoYear: item.periodoPrevisto.year,
          presupuestoMonth: item.periodoPrevisto.month,
          presupuestoQuincena: item.periodoPrevisto.quincena,
          presupuestoCategoria: res?.categoria || CATEGORIA_REGALOS_NOMBRE,
          margenDiasPresupuesto: item.margenDias || MARGEN_PRESUPUESTO_REGALO_DEFAULT,
        });
      }
      mostrarAviso(`Se reajustaron ${regalosPorAnticipar.length} regalo(s) a su quincena anticipada.`);
    } catch (err) {
      setErrorGlobal(err?.message || "No se pudieron reajustar todos los regalos.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCambiarEstado = async (item, nuevoEstado) => {
    setBusyId(item.id);
    try {
      await updateRegalo(item.id, { estado: nuevoEstado });
      mostrarAviso(
        nuevoEstado === "comprado"
          ? "Regalo marcado como comprado."
          : nuevoEstado === "entregado"
            ? "¡Regalo marcado como entregado!"
            : "Regalo devuelto a planificado."
      );
    } catch (err) {
      setErrorGlobal(err?.message || "No se pudo cambiar el estado.");
    } finally {
      setBusyId(null);
    }
  };

  const handleEliminar = async (item) => {
    const msg = item.presupuestado
      ? `¿Eliminar "${item.producto}"? También se descontará ${fmtDOP(item.presupuestoMontoDOP)} de la categoría "${item.presupuestoCategoria || "Regalos"}" en ${periodoTexto({ year: item.presupuestoYear, month: item.presupuestoMonth, quincena: item.presupuestoQuincena })}.`
      : `¿Eliminar "${item.producto}" de tu lista de regalos?`;
    if (!(await confirm(msg))) return;
    setBusyId(item.id);
    try {
      if (item.presupuestado && item.presupuestoYear && item.presupuestoMonth && item.presupuestoQuincena) {
        await ajustarPresupuestoRegalos({
          year: item.presupuestoYear,
          month: item.presupuestoMonth,
          quincena: item.presupuestoQuincena,
          delta: -(Number(item.presupuestoMontoDOP) || 0),
          categoria: item.presupuestoCategoria || CATEGORIA_REGALOS_NOMBRE,
        });
      }
      await deleteRegalo(item.id);
      mostrarAviso("Regalo eliminado.");
    } catch (err) {
      setErrorGlobal(err?.message || "No se pudo eliminar.");
    } finally {
      setBusyId(null);
    }
  };

  const dispararFotoRapida = (item) => {
    quickPhotoTargetRef.current = item;
    if (quickPhotoRef.current) quickPhotoRef.current.click();
  };

  const handleSubidaFotoRapida = async (e) => {
    const file = e.target.files?.[0];
    const target = quickPhotoTargetRef.current;
    e.target.value = "";
    if (!file || !target?.id) return;
    setSubiendoFotoId(target.id);
    try {
      await uploadRegaloImagen(target.id, file);
      mostrarAviso("Imagen actualizada.");
    } catch (err) {
      setErrorGlobal("No se pudo subir la imagen: " + (err?.message || String(err)));
    } finally {
      setSubiendoFotoId(null);
      quickPhotoTargetRef.current = null;
    }
  };

  const abrirModalGasto = (item) => {
    setGastoItem(item);
    setGastoFecha(hoyLocalISO());
    setGastoCuentaId(cuentas?.[0]?.id || "");
    setGastoError(null);
  };

  const handleRegistrarGasto = async (e) => {
    e.preventDefault();
    if (!gastoItem) return;
    if (gastoItem.totalDOP <= 0) {
      setGastoError("Este regalo no tiene monto válido.");
      return;
    }
    setGastoSaving(true);
    setGastoError(null);
    try {
      const catFinal = await ensureCategoriaRegalos();
      const cta = (cuentas || []).find((c) => c.id === gastoCuentaId) || null;
      const movRef = await addMovimiento({
        type: "Gasto",
        category: catFinal,
        amount: gastoItem.totalDOP,
        description: `Regalo para ${gastoItem.contactoNombre}${gastoItem.contactoObj?.parentesco || gastoItem.contactoParentesco ? ` (${gastoItem.contactoObj?.parentesco || gastoItem.contactoParentesco})` : ""} (${gastoItem.ocasion}): ${gastoItem.producto}`,
        date: gastoFecha || hoyLocalISO(),
        clasificacion: "Variable",
        metodoPago: cta ? "Transferencia" : "Efectivo",
        cuentaOrigenId: cta ? cta.id : null,
        cuentaOrigenNombre: cta ? cta.nombre : "",
      });
      await updateRegalo(gastoItem.id, {
        estado: gastoItem.estado === "planificado" ? "comprado" : gastoItem.estado,
        gastoRegistradoId: movRef?.id || null,
      });
      setGastoItem(null);
      mostrarAviso(`Gasto de ${fmtDOP(gastoItem.totalDOP)} registrado en "${catFinal}".`);
    } catch (err) {
      setGastoError(err?.message || "No se pudo registrar el gasto.");
    } finally {
      setGastoSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: 1120, margin: "0 auto", paddingBottom: 32 }}>
      <input
        ref={quickPhotoRef}
        type="file"
        accept="image/*,.webp,.avif,.png,.jpg,.jpeg"
        onChange={handleSubidaFotoRapida}
        style={{ display: "none" }}
      />

      {/* Encabezado */}
      <div
        style={{
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: 12,
          padding: 16,
          marginBottom: 16,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2 className="despensa-tab-font" style={{ margin: 0, fontSize: 19, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
              <Gift size={19} style={{ color: "#ec4899" }} /> Lista de regalos
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--ink-soft)" }}>
              Asocia regalos a tus contactos (personas físicas), elige la ocasión o cumpleaños y agrégalos directo a la categoría <strong>Regalos</strong> del presupuesto.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate("contactos")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 12px",
                  fontSize: 12.5,
                  fontWeight: 500,
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  cursor: "pointer",
                }}
              >
                <User size={14} /> Contactos ({personasFisicas.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => abrirNuevo()}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                fontSize: 12.5,
                fontWeight: 600,
                borderRadius: 8,
                border: "none",
                background: "var(--sage)",
                color: "#fff",
                cursor: "pointer",
              }}
            >
              <Plus size={15} /> Agregar regalo
            </button>
          </div>
        </div>

        {/* KPIs compactos */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
          <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Regalos pendientes</div>
            <div className="despensa-mono" style={{ fontSize: 20, fontWeight: 700, color: "var(--ink)", marginTop: 2 }}>
              {resumen.planificados}
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
              {resumen.proximo
                ? `Próx.: ${formatearFechaRegalo(resumen.proximo.fechaEvento)}`
                : "Sin fecha próxima"}
            </div>
          </div>

          <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Total planificado</div>
            <div className="despensa-mono" style={{ fontSize: 18, fontWeight: 700, color: "var(--ink)", marginTop: 3 }}>
              {fmtDOP(resumen.totalPlanificadoDOP)}
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>estimado pendiente</div>
          </div>

          <div style={{ background: "var(--sage-bg)", border: "1px solid var(--sage)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--sage)", display: "flex", alignItems: "center", gap: 4 }}>
              <Wallet size={12} /> En presupuesto ({resumen.enPresupuesto})
            </div>
            <div className="despensa-mono" style={{ fontSize: 18, fontWeight: 700, color: "var(--sage)", marginTop: 3 }}>
              {fmtDOP(resumen.totalPresupuestadoDOP)}
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
              Categoría: <strong>{CATEGORIA_REGALOS_NOMBRE}</strong>
              {!tieneCategoriaRegalos ? " (se creará auto)" : ""}
            </div>
          </div>

          <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Comprados / Entregados</div>
            <div className="despensa-mono" style={{ fontSize: 20, fontWeight: 700, color: "var(--ink)", marginTop: 2 }}>
              {resumen.compradosOEntregados}
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>de {resumen.total} total</div>
          </div>
        </div>

        {/* Próximos cumpleaños desde Contactos (personas físicas) */}
        {cumpleanosProximos.length > 0 && (
          <div
            style={{
              background: "var(--paper)",
              border: "1px solid var(--line)",
              borderRadius: 10,
              padding: "10px 12px",
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
              <Cake size={14} style={{ color: "#ec4899" }} /> Próximos cumpleaños de tus contactos
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {cumpleanosProximos.map(({ contacto, proximaFecha, dias, etiquetaCorto }) => (
                <div
                  key={contacto.id}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 10px",
                    borderRadius: 8,
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    fontSize: 12,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, color: "var(--ink)" }}>
                      {contacto.nombre}
                      {contacto.parentesco && (
                        <span style={{ fontWeight: 500, fontSize: 11, color: "var(--ink-soft)" }}> · {contacto.parentesco}</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: dias <= 15 ? "#db2777" : "var(--ink-soft)" }}>
                      {etiquetaCorto} · {dias === 0 ? "¡Hoy!" : dias === 1 ? "Mañana" : `en ${dias} días`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => abrirNuevo({ contacto, ocasion: "Cumpleaños", fechaEvento: proximaFecha })}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 3,
                      padding: "4px 8px",
                      fontSize: 11,
                      fontWeight: 600,
                      borderRadius: 6,
                      border: "1px solid #ec4899",
                      background: "rgba(236,72,153,0.08)",
                      color: "#db2777",
                      cursor: "pointer",
                    }}
                  >
                    <Plus size={11} /> Regalo
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Mensajes */}
      {mensaje && (
        <div
          style={{
            marginBottom: 12,
            padding: "10px 12px",
            borderRadius: 9,
            background: "var(--sage-bg)",
            border: "1px solid var(--sage)",
            color: "var(--sage)",
            fontSize: 12.5,
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Check size={15} /> {mensaje}
        </div>
      )}
      {errorGlobal && (
        <div
          style={{
            marginBottom: 12,
            padding: "10px 12px",
            borderRadius: 9,
            background: "var(--stamp-bg, rgba(239,68,68,0.12))",
            border: "1px solid var(--stamp)",
            color: "var(--stamp)",
            fontSize: 12.5,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <AlertCircle size={15} /> {errorGlobal}
        </div>
      )}
      {regalosPorAnticipar.length > 0 && (
        <div
          style={{
            marginBottom: 12,
            padding: "10px 12px",
            borderRadius: 9,
            background: "rgba(217,119,6,0.10)",
            border: "1px solid var(--amber, #d97706)",
            color: "var(--ink)",
            fontSize: 12.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
            <AlertCircle size={15} style={{ color: "var(--amber, #d97706)", flexShrink: 0 }} />
            <span>
              {regalosPorAnticipar.length === 1
                ? "Tienes 1 regalo presupuestado"
                : `Tienes ${regalosPorAnticipar.length} regalos presupuestados`}{" "}
              sin el margen de anticipación (mín. 30 días antes del evento).
            </span>
          </div>
          <button
            type="button"
            disabled={busyId === "bulk-anticipar"}
            onClick={handleAnticiparTodos}
            style={{
              padding: "6px 11px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 7,
              border: "1px solid var(--amber, #d97706)",
              background: "var(--card)",
              color: "var(--amber, #d97706)",
              cursor: busyId === "bulk-anticipar" ? "wait" : "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {busyId === "bulk-anticipar" ? "Reajustando…" : "Mover al mes anterior"}
          </button>
        </div>
      )}

      {/* Filtros */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {[
            { id: "todos", label: `Todos (${resumen.total})` },
            { id: "planificado", label: `Planificados (${resumen.planificados})` },
            { id: "presupuestado", label: `En presupuesto (${resumen.enPresupuesto})` },
            { id: "comprado", label: "Comprados" },
            { id: "entregado", label: "Entregados" },
          ].map((f) => {
            const activo = filtroEstado === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltroEstado(f.id)}
                style={{
                  padding: "6px 11px",
                  fontSize: 12,
                  fontWeight: activo ? 700 : 500,
                  borderRadius: 8,
                  border: activo ? "1.5px solid var(--sage)" : "1px solid var(--line)",
                  background: activo ? "var(--sage-bg)" : "var(--card)",
                  color: activo ? "var(--sage)" : "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {personasEnRegalos.length > 0 && (
            <select
              value={filtroContacto}
              onChange={(e) => setFiltroContacto(e.target.value)}
              style={{ padding: "7px 10px", fontSize: 12, borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)" }}
            >
              <option value="todos">Todas las personas</option>
              {personasEnRegalos.map((p) => (
                <option key={p.key} value={p.key}>{p.nombre}</option>
              ))}
            </select>
          )}
          <select
            value={filtroOcasion}
            onChange={(e) => setFiltroOcasion(e.target.value)}
            style={{ padding: "7px 10px", fontSize: 12, borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)" }}
          >
            <option value="todas">Todas las ocasiones</option>
            {OCASIONES_REGALO.map((oc) => (
              <option key={oc} value={oc}>{oc}</option>
            ))}
          </select>
          <div style={{ position: "relative", minWidth: 180 }}>
            <Search size={13} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--ink-soft)" }} />
            <input
              type="text"
              placeholder="Buscar regalo…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              style={{
                width: "100%",
                padding: "7px 10px 7px 30px",
                fontSize: 12,
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--ink)",
              }}
            />
          </div>
        </div>
      </div>

      {/* Estado vacío o grilla */}
      {itemsFiltrados.length === 0 ? (
        <div
          style={{
            background: "var(--card)",
            border: "1px dashed var(--line)",
            borderRadius: 12,
            padding: "2.2rem 1.2rem",
            textAlign: "center",
            color: "var(--ink-soft)",
          }}
        >
          <Gift size={32} style={{ color: "#ec4899", opacity: 0.65, marginBottom: 8 }} />
          <div style={{ fontSize: 14, fontWeight: 600, color: "var(--ink)", marginBottom: 4 }}>
            {regalos.length === 0 ? "Tu lista de regalos está vacía" : "No hay regalos que coincidan con el filtro"}
          </div>
          <div style={{ fontSize: 12.5, maxWidth: 460, margin: "0 auto 14px", lineHeight: 1.45 }}>
            {personasFisicas.length === 0
              ? "Primero agrega personas físicas (por ejemplo tu madre o familiares) con su fecha de cumpleaños en Contactos para poder asociarles regalos."
              : "Agrega un regalo para un cumpleaños, Día de las Madres u otra fecha y márcalo para incluirlo en tu presupuesto bajo la categoría Regalos."}
          </div>
          <div style={{ display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
            {personasFisicas.length === 0 && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate("contactos")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "8px 14px",
                  fontSize: 12.5,
                  fontWeight: 500,
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  cursor: "pointer",
                }}
              >
                <User size={14} /> Ir a Contactos <ArrowRight size={13} />
              </button>
            )}
            <button
              type="button"
              onClick={() => abrirNuevo()}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "8px 15px",
                fontSize: 12.5,
                fontWeight: 600,
                borderRadius: 8,
                border: "none",
                background: "var(--sage)",
                color: "#fff",
                cursor: "pointer",
              }}
            >
              <Plus size={14} /> Agregar primer regalo
            </button>
          </div>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))",
            gap: 14,
          }}
        >
          {itemsFiltrados.map((item) => {
            const esEntregado = item.estado === "entregado";
            const esComprado = item.estado === "comprado";
            const isBusy = busyId === item.id;

            return (
              <article
                key={item.id}
                style={{
                  background: "var(--card)",
                  border: esEntregado
                    ? "1.5px solid var(--sage)"
                    : item.presupuestado
                      ? "1.5px solid var(--sage)"
                      : "1px solid var(--line)",
                  borderRadius: 12,
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                  opacity: esEntregado ? 0.88 : 1,
                }}
              >
                {/* Imagen */}
                <div
                  style={{
                    position: "relative",
                    width: "100%",
                    aspectRatio: "4 / 3",
                    background: "#ffffff",
                    padding: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderBottom: "1px solid var(--line)",
                    overflow: "hidden",
                  }}
                >
                  {item.imagenUrl ? (
                    <ProductoImagen
                      src={item.imagenUrl}
                      alt={item.producto}
                      fit="contain"
                      fallback={<Gift size={38} style={{ color: "#ec4899", opacity: 0.45 }} />}
                    />
                  ) : (
                    <Gift size={40} style={{ color: "#ec4899", opacity: 0.35 }} />
                  )}

                  <span
                    style={{
                      position: "absolute",
                      top: 8,
                      left: 8,
                      padding: "3px 8px",
                      borderRadius: 6,
                      fontSize: 10.5,
                      fontWeight: 700,
                      background: esEntregado
                        ? "var(--sage)"
                        : esComprado
                          ? "var(--blue)"
                          : "#fdf2f8",
                      color: esEntregado || esComprado ? "#fff" : "#be185d",
                      border: esEntregado || esComprado ? "none" : "1px solid #fbcfe8",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    {esEntregado ? "Entregado" : esComprado ? "Comprado" : item.ocasion}
                  </span>

                  <button
                    type="button"
                    onClick={() => dispararFotoRapida(item)}
                    disabled={subiendoFotoId === item.id}
                    title="Subir o cambiar foto"
                    style={{
                      position: "absolute",
                      bottom: 8,
                      right: 8,
                      width: 30,
                      height: 30,
                      borderRadius: 8,
                      border: "1px solid rgba(0,0,0,0.12)",
                      background: "rgba(255,255,255,0.92)",
                      color: "#334155",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                    }}
                  >
                    <Camera size={14} />
                  </button>
                </div>

                {/* Cuerpo */}
                <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap", marginBottom: 3 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 600, color: "#db2777", minWidth: 0 }}>
                        <User size={12} style={{ flexShrink: 0 }} />
                        <span>
                          Para: {item.contactoObj?.nombre || item.contactoNombre || "Sin asignar"}
                          {(item.contactoObj?.parentesco || item.contactoParentesco) && (
                            <span style={{ fontWeight: 500, color: "var(--ink-soft)" }}>
                              {" "}· {item.contactoObj?.parentesco || item.contactoParentesco}
                            </span>
                          )}
                        </span>
                      </div>
                      {!item.contactoId && todosLosContactos.length > 0 && (
                        <button
                          type="button"
                          onClick={() => abrirEditar(item)}
                          style={{
                            padding: "1px 7px",
                            fontSize: 10.5,
                            fontWeight: 600,
                            borderRadius: 5,
                            border: "1px solid #ec4899",
                            background: "rgba(236,72,153,0.08)",
                            color: "#db2777",
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          Asociar contacto
                        </button>
                      )}
                    </div>
                    <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "var(--ink)", lineHeight: 1.3 }}>
                      {item.producto}
                    </h3>
                    {item.fechaEvento && (
                      <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "var(--ink-soft)", marginTop: 4, flexWrap: "wrap" }}>
                        <CalendarDays size={12} />
                        <span>{item.ocasion} · {formatearFechaRegalo(item.fechaEvento)}</span>
                        {item.etiquetaTiempo && item.estado === "planificado" && (
                          <span
                            style={{
                              fontWeight: 600,
                              color: item.dias !== null && item.dias <= 14 && item.dias >= 0 ? "var(--stamp)" : "var(--ink-soft)",
                            }}
                          >
                            ({item.etiquetaTiempo})
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Precio */}
                  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                    <div className="despensa-mono" style={{ fontSize: 17, fontWeight: 700, color: "var(--ink)" }}>
                      {item.totalDOP > 0 ? fmtDOP(item.totalDOP) : "Sin monto"}
                    </div>
                    {item.moneda === "USD" && item.totalUSD > 0 && (
                      <span className="despensa-mono" style={{ fontSize: 11, color: "var(--ink-soft)", display: "inline-flex", alignItems: "center", gap: 3 }}>
                        <Truck size={11} /> {fmtUSD(item.totalUSD)}
                      </span>
                    )}
                  </div>

                  {/* Bloque de Presupuesto */}
                  <div
                    style={{
                      padding: "7px 9px",
                      borderRadius: 8,
                      border: item.presupuestado ? "1px solid var(--sage)" : "1px dashed var(--line)",
                      background: item.presupuestado ? "var(--sage-bg)" : "var(--paper)",
                      fontSize: 11.5,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                    }}
                  >
                    {item.presupuestado ? (
                      <>
                        <div style={{ color: "var(--sage)", fontWeight: 600, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                            <Wallet size={12} /> En presupuesto · {item.presupuestoCategoria || CATEGORIA_REGALOS_NOMBRE}
                          </div>
                          <div className="despensa-mono" style={{ fontSize: 10.5, fontWeight: 500, color: "var(--ink-soft)" }}>
                            {periodoTexto({
                              year: item.presupuestoYear,
                              month: item.presupuestoMonth,
                              quincena: item.presupuestoQuincena,
                            })} · {fmtDOP(item.presupuestoMontoDOP)}
                          </div>
                          {item.necesitaAnticipar && item.periodoPrevisto && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAnticiparRegalo(item)}
                              style={{
                                marginTop: 4,
                                padding: "2px 7px",
                                fontSize: 10.5,
                                fontWeight: 600,
                                borderRadius: 5,
                                border: "1px solid var(--amber, #d97706)",
                                background: "var(--card)",
                                color: "var(--amber, #d97706)",
                                cursor: "pointer",
                              }}
                            >
                              Anticipar a {periodoTexto(item.periodoPrevisto)}
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleTogglePresupuesto(item)}
                          title="Quitar del presupuesto"
                          style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 2, fontSize: 11 }}
                        >
                          <X size={13} />
                        </button>
                      </>
                    ) : (
                      <>
                        <span style={{ color: "var(--ink-soft)" }}>
                          {item.periodoPrevisto ? `Sugerido: ${periodoTexto(item.periodoPrevisto)}` : "No presupuestado"}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleTogglePresupuesto(item)}
                          style={{
                            padding: "3px 8px",
                            fontSize: 11,
                            fontWeight: 600,
                            borderRadius: 6,
                            border: "1px solid var(--sage)",
                            background: "var(--card)",
                            color: "var(--sage)",
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          + Presupuestar
                        </button>
                      </>
                    )}
                  </div>

                  {item.notas && (
                    <div style={{ fontSize: 11.5, color: "var(--ink-soft)", lineHeight: 1.35 }}>
                      {item.notas}
                    </div>
                  )}

                  {/* Acciones */}
                  <div style={{ marginTop: "auto", paddingTop: 6, borderTop: "1px solid var(--line-soft)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                      {item.estado === "planificado" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCambiarEstado(item, "comprado")}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "5px 9px",
                            fontSize: 11.5,
                            fontWeight: 600,
                            borderRadius: 7,
                            border: "none",
                            background: "var(--sage)",
                            color: "#fff",
                            cursor: "pointer",
                          }}
                        >
                          <Check size={12} /> Comprado
                        </button>
                      )}
                      {item.estado === "comprado" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCambiarEstado(item, "entregado")}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "5px 9px",
                            fontSize: 11.5,
                            fontWeight: 600,
                            borderRadius: 7,
                            border: "none",
                            background: "var(--sage)",
                            color: "#fff",
                            cursor: "pointer",
                          }}
                        >
                          <CheckCircle2 size={12} /> Entregado
                        </button>
                      )}
                      {!item.gastoRegistradoId && item.totalDOP > 0 && (
                        <button
                          type="button"
                          onClick={() => abrirModalGasto(item)}
                          title="Registrar gasto en Movimientos (categoría Regalos)"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "5px 8px",
                            fontSize: 11,
                            fontWeight: 500,
                            borderRadius: 7,
                            border: "1px solid var(--line)",
                            background: "var(--paper)",
                            color: "var(--ink)",
                            cursor: "pointer",
                          }}
                        >
                          <Receipt size={12} /> Gasto
                        </button>
                      )}
                      {item.enlace && (
                        <a
                          href={item.enlace}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Abrir enlace"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            padding: "5px 7px",
                            borderRadius: 7,
                            border: "1px solid var(--line)",
                            background: "var(--paper)",
                            color: "var(--ink-soft)",
                          }}
                        >
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 2 }}>
                      <button
                        type="button"
                        onClick={() => abrirEditar(item)}
                        title="Editar"
                        style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 5 }}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEliminar(item)}
                        title="Eliminar"
                        style={{ background: "none", border: "none", color: "var(--stamp)", cursor: "pointer", padding: 5 }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Agregar / Editar Regalo */}
      {showFormModal &&
        createPortal(
          <div
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1300, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
            onClick={() => !savingForm && setShowFormModal(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ width: "100%", maxWidth: 490, maxHeight: "90vh", overflowY: "auto", background: "var(--card)", border: "1px solid var(--line)", borderRadius: 14, padding: 18, color: "var(--ink)" }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", gap: 7 }}>
                  <Gift size={17} style={{ color: "#ec4899" }} />
                  {editItem ? "Editar regalo" : "Agregar regalo"}
                </h3>
                <button type="button" onClick={() => setShowFormModal(false)} style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer" }}>
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleGuardarForm} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {/* Contacto (destinatario) */}
                <div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)" }}>
                      Contacto (destinatario)
                    </label>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowFormModal(false);
                          onNavigate("contactos");
                        }}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          fontSize: 11,
                          fontWeight: 600,
                          color: "var(--sage)",
                          cursor: "pointer",
                        }}
                      >
                        + Ir a Contactos
                      </button>
                    )}
                  </div>
                  {todosLosContactos.length > 0 ? (
                    <select
                      value={form.contactoId}
                      onChange={(e) => handleSeleccionContacto(e.target.value)}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    >
                      <option value="">— Seleccionar contacto —</option>
                      {personasFisicas.length > 0 && (
                        <optgroup label="Personas físicas">
                          {personasFisicas.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombre}
                              {c.parentesco ? ` — ${c.parentesco}` : ""}
                              {c.cumpleanos ? ` (Cumple: ${formatearCumpleanosCorto(c.cumpleanos)})` : ""}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {otrosContactos.length > 0 && (
                        <optgroup label="Otros contactos">
                          {otrosContactos.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombre}
                              {c.parentesco ? ` — ${c.parentesco}` : ""}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  ) : (
                    <input
                      type="text"
                      placeholder="Nombre de la persona (ej. Ana Cándida)"
                      value={form.contactoNombre}
                      onChange={(e) => setForm((f) => ({ ...f, contactoNombre: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  )}
                  {contactosSugeridosOcasion.length > 0 && !form.contactoId && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                      <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>Sugerido:</span>
                      {contactosSugeridosOcasion.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSeleccionContacto(c.id)}
                          style={{
                            padding: "2px 8px",
                            fontSize: 11,
                            fontWeight: 600,
                            borderRadius: 6,
                            border: "1px solid #ec4899",
                            background: "rgba(236,72,153,0.08)",
                            color: "#db2777",
                            cursor: "pointer",
                          }}
                        >
                          {c.nombre}{c.parentesco ? ` (${c.parentesco})` : ""}
                        </button>
                      ))}
                    </div>
                  )}
                  {todosLosContactos.length > 0 && !form.contactoId && (
                    <input
                      type="text"
                      placeholder="O escribe el nombre si aún no está en Contactos"
                      value={form.contactoNombre}
                      onChange={(e) => setForm((f) => ({ ...f, contactoNombre: e.target.value }))}
                      style={{ width: "100%", marginTop: 6, padding: "7px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  )}
                </div>

                {/* Ocasión y Fecha */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Ocasión</label>
                    <select
                      value={form.ocasion}
                      onChange={(e) => handleSeleccionOcasion(e.target.value)}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    >
                      {OCASIONES_REGALO.map((oc) => (
                        <option key={oc} value={oc}>{oc}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Fecha del regalo</label>
                    <input
                      type="date"
                      value={form.fechaEvento}
                      onChange={(e) => setForm((f) => ({ ...f, fechaEvento: e.target.value }))}
                      style={{ width: "100%", padding: "7px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                </div>

                {/* Producto / Regalo */}
                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>¿Qué regalo es?</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Perfume, Cartera, Reloj, Arreglo floral…"
                    value={form.producto}
                    onChange={(e) => setForm((f) => ({ ...f, producto: e.target.value }))}
                    style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  />
                </div>

                {/* Moneda y Precio */}
                <div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                    <label style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>Costo estimado</label>
                    <div style={{ display: "inline-flex", border: "1px solid var(--line)", borderRadius: 7, overflow: "hidden" }}>
                      {["DOP", "USD"].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, moneda: m }))}
                          style={{
                            padding: "3px 9px",
                            fontSize: 11,
                            fontWeight: 600,
                            border: "none",
                            background: form.moneda === m ? "var(--sage)" : "var(--paper)",
                            color: form.moneda === m ? "#fff" : "var(--ink-soft)",
                            cursor: "pointer",
                          }}
                        >
                          {m === "DOP" ? "RD$" : "US$"}
                        </button>
                      ))}
                    </div>
                  </div>

                  {form.moneda === "DOP" ? (
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Precio en RD$"
                      value={form.precioDOP}
                      onChange={(e) => setForm((f) => ({ ...f, precioDOP: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Precio US$"
                        value={form.precioOfertaUSD}
                        onChange={(e) => setForm((f) => ({ ...f, precioOfertaUSD: e.target.value }))}
                        style={{ padding: "8px 9px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                      />
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        placeholder="Peso (lb)"
                        value={form.pesoLb}
                        onChange={(e) => actualizarPesoOTarifa("pesoLb", e.target.value)}
                        style={{ padding: "8px 9px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Envío US$"
                        value={form.envioEstimadoUSD}
                        onChange={(e) => setForm((f) => ({ ...f, envioEstimadoUSD: e.target.value }))}
                        style={{ padding: "8px 9px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                      />
                    </div>
                  )}
                  {form.moneda === "USD" && totalPreviewFormDOP > 0 && (
                    <div className="despensa-mono" style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 4 }}>
                      ≈ {fmtDOP(totalPreviewFormDOP)} (tasa RD$ {tasaUSD})
                    </div>
                  )}
                </div>

                {/* Inclusión en presupuesto */}
                <div
                  style={{
                    padding: "9px 11px",
                    borderRadius: 9,
                    border: form.incluirEnPresupuesto ? "1px solid var(--sage)" : "1px solid var(--line)",
                    background: form.incluirEnPresupuesto ? "var(--sage-bg)" : "var(--paper)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <label style={{ display: "flex", alignItems: "flex-start", gap: 8, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={form.incluirEnPresupuesto}
                      onChange={(e) => setForm((f) => ({ ...f, incluirEnPresupuesto: e.target.checked }))}
                      style={{ marginTop: 2 }}
                    />
                    <div style={{ fontSize: 12 }}>
                      <div style={{ fontWeight: 600, color: "var(--ink)" }}>
                        Incluir en el presupuesto (categoría «Regalos»)
                      </div>
                      <div style={{ color: "var(--ink-soft)", marginTop: 2 }}>
                        {periodoPreviewForm && totalPreviewFormDOP > 0
                          ? `Se sumará ${fmtDOP(totalPreviewFormDOP)} en ${periodoTexto(periodoPreviewForm)} (${form.margenDiasPresupuesto} días antes).`
                          : "Selecciona una fecha y un monto para ver en qué quincena entrará."}
                      </div>
                    </div>
                  </label>
                  {form.incluirEnPresupuesto && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, paddingLeft: 22 }}>
                      <label style={{ fontSize: 11.5, color: "var(--ink-soft)", whiteSpace: "nowrap" }}>Anticipación:</label>
                      <select
                        value={form.margenDiasPresupuesto}
                        onChange={(e) => setForm((f) => ({ ...f, margenDiasPresupuesto: Number(e.target.value) || MARGEN_PRESUPUESTO_REGALO_DEFAULT }))}
                        style={{ flex: 1, padding: "5px 8px", fontSize: 12, borderRadius: 7, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)" }}
                      >
                        {OPCIONES_MARGEN_REGALO.map((op) => (
                          <option key={op.dias} value={op.dias}>{op.label}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Enlace y Foto */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Enlace (opcional)</label>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={form.enlace}
                      onChange={(e) => setForm((f) => ({ ...f, enlace: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>URL imagen (opcional)</label>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={form.imagenUrl}
                      onChange={(e) => {
                        setForm((f) => ({ ...f, imagenUrl: e.target.value }));
                        setFotoPreview(e.target.value || null);
                      }}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                    />
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "6px 10px",
                      fontSize: 12,
                      borderRadius: 7,
                      border: "1px solid var(--line)",
                      background: "var(--paper)",
                      color: "var(--ink)",
                      cursor: "pointer",
                    }}
                  >
                    <Camera size={13} /> Subir foto
                    <input type="file" accept="image/*,.webp,.avif,.png,.jpg,.jpeg" onChange={handleSeleccionFotoModal} style={{ display: "none" }} />
                  </label>
                  {fotoPreview && (
                    <div style={{ width: 42, height: 42, borderRadius: 7, background: "#fff", border: "1px solid var(--line)", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", padding: 2 }}>
                      <img src={fotoPreview} alt="Vista previa" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                    </div>
                  )}
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Notas (opcional)</label>
                  <input
                    type="text"
                    placeholder="Talla, color preferido, tienda…"
                    value={form.notas}
                    onChange={(e) => setForm((f) => ({ ...f, notas: e.target.value }))}
                    style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  />
                </div>

                {formError && (
                  <div style={{ fontSize: 12, color: "var(--stamp)", background: "var(--stamp-bg)", padding: "8px 10px", borderRadius: 7 }}>
                    {formError}
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={() => setShowFormModal(false)}
                    style={{ padding: "8px 14px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingForm}
                    style={{ padding: "8px 16px", fontSize: 12.5, fontWeight: 700, borderRadius: 8, border: "none", background: "var(--sage)", color: "#fff", cursor: savingForm ? "wait" : "pointer" }}
                  >
                    {savingForm ? "Guardando…" : editItem ? "Guardar cambios" : "Guardar regalo"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Registrar Gasto */}
      {gastoItem &&
        createPortal(
          <div
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1300, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
            onClick={() => !gastoSaving && setGastoItem(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ width: "100%", maxWidth: 420, background: "var(--card)", border: "1px solid var(--line)", borderRadius: 14, padding: 18, color: "var(--ink)" }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 7 }}>
                  <Receipt size={16} style={{ color: "var(--sage)" }} /> Registrar gasto en Regalos
                </h3>
                <button type="button" onClick={() => setGastoItem(null)} style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer" }}>
                  <X size={18} />
                </button>
              </div>
              <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "var(--ink-soft)" }}>
                <strong>{gastoItem.producto}</strong> para {gastoItem.contactoObj?.nombre || gastoItem.contactoNombre}
                {(gastoItem.contactoObj?.parentesco || gastoItem.contactoParentesco) ? ` (${gastoItem.contactoObj?.parentesco || gastoItem.contactoParentesco})` : ""} ·{" "}
                <span className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)" }}>{fmtDOP(gastoItem.totalDOP)}</span>
              </p>
              <form onSubmit={handleRegistrarGasto} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Fecha de compra</label>
                  <input
                    type="date"
                    value={gastoFecha}
                    onChange={(e) => setGastoFecha(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>Cuenta de origen (opcional)</label>
                  <select
                    value={gastoCuentaId}
                    onChange={(e) => setGastoCuentaId(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
                  >
                    <option value="">Efectivo / Sin descontar de cuenta</option>
                    {(cuentas || []).map((c) => (
                      <option key={c.id} value={c.id}>{c.nombre}</option>
                    ))}
                  </select>
                </div>
                {gastoError && (
                  <div style={{ fontSize: 12, color: "var(--stamp)", background: "var(--stamp-bg)", padding: "7px 10px", borderRadius: 7 }}>
                    {gastoError}
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                  <button type="button" onClick={() => setGastoItem(null)} style={{ padding: "8px 13px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={gastoSaving} style={{ padding: "8px 16px", fontSize: 12.5, fontWeight: 700, borderRadius: 8, border: "none", background: "var(--sage)", color: "#fff", cursor: "pointer" }}>
                    {gastoSaving ? "Registrando…" : "Registrar gasto"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
