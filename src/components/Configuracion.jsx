import React, { useEffect, useMemo, useState } from "react";
import { Sun, Moon, Mail, LineChart, User as UserIcon, LogOut, Check, HandCoins, PiggyBank, Trophy, Gauge, Bot, Palette, Heart, Sparkles, AlertTriangle, Trash2, Lock, Phone, Landmark, MessageSquare, Send, Loader2, Eye, EyeOff, ShieldCheck, LayoutGrid, RefreshCw, Bell, BellOff, Smartphone, Share, CreditCard } from "lucide-react";
import { watchNotifConfig, saveNotifConfig, watchAccionesConfig, saveAccionesConfig, watchDiezmoConfig, saveDiezmoConfig, watchAhorroAutoConfig, saveAhorroAutoConfig, watchLiquidezTarjetaConfig, saveLiquidezTarjetaConfig, watchCategoriasPuntosConfig, saveCategoriasPuntosConfig, watchTopesAjusteConfig, saveTopeAjuste, watchDiasCobroConfig, saveDiasCobroConfig, watchIntegracionCorreoConfig, saveIntegracionCorreoConfig, watchIntegracionCorreoEstado, watchPerfilPersonal, savePerfilPersonal, watchActualizacionPreciosAutoConfig, saveActualizacionPreciosAutoConfig, watchReportesQuincenaConfig, saveReportesQuincenaConfig, registrarEnvioReporteEmail, encolarCorreoPresupuestoQuincena, getPresupuestoAnualOnce, getChecklistPeriodoOnce, watchUsuariosRegistrados, eliminarCuentaUsuario, watchWhatsappNotifConfig, saveWhatsappNotifConfig, watchPushNotifConfig, savePushNotifConfig, updateEntidad, updatePrestamo, watchInicioOrden, saveInicioOrden } from "../lib/db";
import { confirm } from "../lib/confirm";
import { GASTO_CATS_FIJO } from "../lib/categorias";
import { esCategoriaNoEsencial } from "../lib/noEsenciales";
import { evaluarEnvioUnDiaAntes } from "../lib/quincenaConfig";
import { construirPresupuestoDetalladoQuincena, construirAsuntoPresupuestoQuincena, formatearEtiquetaPeriodo, formatearFechaLargaEs } from "../lib/presupuestoQuincenaReporte";
import { generarHtmlDashboardEmail, enviarReportePorGmail } from "../lib/emailReporteQuincena";
import { getOrRequestGmailAccessToken, getCachedGmailAccessToken, clearCachedGmailAccessToken } from "../firebase";
import { calcularNivelEndeudamientoActual, MONTO_MINIMO_AHORRO_DEFAULT, UMBRAL_ENDEUDAMIENTO_DEFAULT } from "../lib/ahorroObligatorio";
import { CONTROL_LIQUIDEZ_TARJETA_DEFAULT, normalizarConfigLiquidezTarjeta, evaluarResumenLiquidezTarjetasHoy } from "../lib/liquidezTarjetaQuincena";
import { detectarEntornoPush, obtenerSuscripcionActual, obtenerEstadoPushServidor, activarNotificacionesPush, desactivarNotificacionesPush, enviarPushPrueba, mostrarNotificacionLocal, sincronizarRecordatoriosPush } from "../lib/webPush";
import { simularEfectivoProximoCobro } from "../lib/efectivoQuincena";
import Switch from "./Switch.jsx";
import ThemeSelector from "./ThemeSelector.jsx";
import ModalPlanesSuscripcion from "./ModalPlanesSuscripcion.jsx";
import { WhatsAppIcon } from "./WhatsAppIcon.jsx";
import { MODULOS_INFO, SECTION_IDS_DEFAULT } from "./Inicio.jsx";
import UserAvatar, { useUserAvatar } from "./UserAvatar.jsx";
import AvatarEditorModal from "./AvatarEditorModal.jsx";
import ApplePayShortcutConfig from "./ApplePayShortcutConfig.jsx";
import ConfiguracionClaudeMcpCard from "./ConfiguracionClaudeMcpCard.jsx";

export default function Configuracion({ theme, onToggleTheme, onSelectTheme, user, onSignOut, categoriasGasto, planActual, isOwner, entidades = [], prestamos = [], tarjetas = [], membresias = [], contratos = [], seguros = [], activos = [], eventos = [], movimientos = [], fuentesIngreso = [], ingresosPuntuales = [], ingresosReportados = [], vacaciones = [], metasAhorro = [], renovaciones = [], cuentas = [], ordenesCompra = [], products = [], checklistTodos = {}, presupuesto = {}, presupuestoYear, tipoCambio, planCombustible = null, onNavigate, onSyncApplePay }) {
  const [showPlanesModal, setShowPlanesModal] = useState(false);
  const [showAvatarEditor, setShowAvatarEditor] = useState(false);
  const liveAvatarConfig = useUserAvatar();
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [usuariosRegistrados, setUsuariosRegistrados] = useState([]);
  const [emailConfig, setEmailConfig] = useState(undefined);
  const [emailInput, setEmailInput] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);
  const [savedEmail, setSavedEmail] = useState(false);

  const [accionesConfig, setAccionesConfig] = useState(undefined);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [savedKey, setSavedKey] = useState(false);

  const [diezmoConfig, setDiezmoConfig] = useState(undefined);
  const [perfilPersonal, setPerfilPersonal] = useState(undefined);
  const [fechaNacimientoInput, setFechaNacimientoInput] = useState("");
  const [savingFechaNacimiento, setSavingFechaNacimiento] = useState(false);
  const [savedFechaNacimiento, setSavedFechaNacimiento] = useState(false);
  const [actualizacionPreciosConfig, setActualizacionPreciosConfig] = useState({ activo: false, frecuencia: "semanal" });
  const [savingActualizacionPrecios, setSavingActualizacionPrecios] = useState(false);
  const [diezmoPorcentaje, setDiezmoPorcentaje] = useState("10");
  const [savingDiezmo, setSavingDiezmo] = useState(false);

  const [ahorroConfig, setAhorroConfig] = useState(undefined);
  const [ahorroPorcentaje, setAhorroPorcentaje] = useState("10");
  const [ahorroMontoMinimo, setAhorroMontoMinimo] = useState(String(MONTO_MINIMO_AHORRO_DEFAULT));
  const [ahorroUmbralDeuda, setAhorroUmbralDeuda] = useState(String(UMBRAL_ENDEUDAMIENTO_DEFAULT));
  const [savingAhorro, setSavingAhorro] = useState(false);
  const [ahorroAviso, setAhorroAviso] = useState(null);

  // Modal de código de verificación (OTP por correo) para desactivar/relajar ahorro obligatorio
  const [otpModal, setOtpModal] = useState(null); // { accionLabel, onVerified }
  const [otpInput, setOtpInput] = useState("");
  const [otpEnviado, setOtpEnviado] = useState(false);
  const [otpEnviando, setOtpEnviando] = useState(false);
  const [otpVerificando, setOtpVerificando] = useState(false);
  const [otpError, setOtpError] = useState(null);
  const [otpInfo, setOtpInfo] = useState(null);

  const endeudamientoActual = useMemo(
    () => calcularNivelEndeudamientoActual({ fuentesIngreso, prestamos, tarjetas, movimientos }),
    [fuentesIngreso, prestamos, tarjetas, movimientos]
  );

  const [categoriasPuntos, setCategoriasPuntos] = useState([]);
  const [savingCategoriasPuntos, setSavingCategoriasPuntos] = useState(false);
  const [topesAjuste, setTopesAjuste] = useState({});
  const [diasCobro, setDiasCobro] = useState([15, 30]);
  const [diasCobroInput, setDiasCobroInput] = useState("15, 30");
  const [savingDiasCobro, setSavingDiasCobro] = useState(false);
  const [diasCobroError, setDiasCobroError] = useState(null);

  const [liquidezConfig, setLiquidezConfig] = useState(CONTROL_LIQUIDEZ_TARJETA_DEFAULT);
  const [liquidezDraft, setLiquidezDraft] = useState(CONTROL_LIQUIDEZ_TARJETA_DEFAULT);
  const [savingLiquidez, setSavingLiquidez] = useState(false);
  const [savedLiquidez, setSavedLiquidez] = useState(false);
  const [liquidezError, setLiquidezError] = useState(null);

  const [integracionCorreoConfig, setIntegracionCorreoConfig] = useState(undefined);
  const [integracionCorreoEstado, setIntegracionCorreoEstado] = useState(undefined);
  const [tarjetasHabilitadasInput, setTarjetasHabilitadasInput] = useState("");
  const [savingIntegracionCorreo, setSavingIntegracionCorreo] = useState(false);
  const [reportesEmailConfig, setReportesEmailConfig] = useState({ email: "iventuramena@gmail.com", activoDiasCobro: true, enviarUnDiaAntes: true, ultimoEnvio: null });
  const [reporteEmailInput, setReporteEmailInput] = useState("iventuramena@gmail.com");
  const [savingReporteEmail, setSavingReporteEmail] = useState(false);
  const [sendingTestReporte, setSendingTestReporte] = useState(false);
  const [sendingAutoTestReporte, setSendingAutoTestReporte] = useState(false);
  const [mostrarPreviewReporte, setMostrarPreviewReporte] = useState(false);
  const [testReporteFeedback, setTestReporteFeedback] = useState(null);
  const [proximoPresupuestoCache, setProximoPresupuestoCache] = useState(null);
  const [proximoChecklistCache, setProximoChecklistCache] = useState(null);
  const [whatsappConfig, setWhatsappConfig] = useState({ activo: true });
  const [savingWhatsapp, setSavingWhatsapp] = useState(false);
  const [telefonosEntidad, setTelefonosEntidad] = useState({});
  const [guardandoTelId, setGuardandoTelId] = useState(null);
  const [guardadoTelId, setGuardadoTelId] = useState(null);

  const [pushEnv, setPushEnv] = useState(() => detectarEntornoPush());
  const [pushSubActiva, setPushSubActiva] = useState(false);
  const [pushModo, setPushModo] = useState(null); // "push" | "local" | null
  const [pushEphemeralKeys, setPushEphemeralKeys] = useState(false);
  const [pushConfig, setPushConfig] = useState({ activo: true, hora: "09:00", pagos: true, supermercado: true });
  const [pushBusy, setPushBusy] = useState(false);
  const [pushTesting, setPushTesting] = useState(false);
  const [pushFeedback, setPushFeedback] = useState(null);

  const inicioOrdenCacheKey = `smart-finance-inicio-orden-v1-${user?.uid || "default"}`;
  const [inicioOrden, setInicioOrden] = useState(() => {
    try {
      const raw = localStorage.getItem(inicioOrdenCacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((id) => SECTION_IDS_DEFAULT.includes(id));
        }
      }
    } catch {}
    return SECTION_IDS_DEFAULT;
  });
  const [inicioResetOk, setInicioResetOk] = useState(false);

  const persistirInicioOrden = (lista) => {
    const filtrada = lista.filter((id) => SECTION_IDS_DEFAULT.includes(id));
    setInicioOrden(filtrada);
    try {
      localStorage.setItem(inicioOrdenCacheKey, JSON.stringify(filtrada));
    } catch {}
    saveInicioOrden(filtrada);
  };

  const handleToggleModuloInicio = (id) => {
    if (inicioOrden.includes(id)) {
      persistirInicioOrden(inicioOrden.filter((x) => x !== id));
    } else {
      persistirInicioOrden([...inicioOrden, id]);
    }
  };

  const handleRestablecerInicio = () => {
    persistirInicioOrden(SECTION_IDS_DEFAULT);
    try {
      localStorage.setItem("smart-finance-inicio-two-cols-v1", JSON.stringify(["gastoMes", "acciones", "dolar"]));
    } catch {}
    setInicioResetOk(true);
    setTimeout(() => setInicioResetOk(false), 2000);
  };

  useEffect(() => {
    const unsub1 = watchNotifConfig(setEmailConfig, () => {});
    const unsub2 = watchAccionesConfig(setAccionesConfig, () => {});
    const unsub3 = watchDiezmoConfig(setDiezmoConfig, () => {});
    const unsub4 = watchAhorroAutoConfig(setAhorroConfig, () => {});
    const unsub5 = watchCategoriasPuntosConfig(setCategoriasPuntos, () => {});
    const unsub6 = watchTopesAjusteConfig(setTopesAjuste, () => {});
    const unsub7 = watchDiasCobroConfig(setDiasCobro, () => {});
    const unsub8 = watchIntegracionCorreoConfig((c) => {
      setIntegracionCorreoConfig(c);
      setTarjetasHabilitadasInput((c.tarjetas || []).join(", "));
    }, () => {});
    const unsub9 = watchIntegracionCorreoEstado(setIntegracionCorreoEstado, () => {});
    const unsub10 = watchPerfilPersonal((p) => {
      setPerfilPersonal(p);
      setFechaNacimientoInput(p?.fechaNacimiento || "");
    }, () => {});
    const unsub11 = watchActualizacionPreciosAutoConfig(setActualizacionPreciosConfig, () => {});
    const unsub12 = watchReportesQuincenaConfig(setReportesEmailConfig, () => {});
    const unsub13 = watchWhatsappNotifConfig(setWhatsappConfig, () => {});
    const unsub14 = watchInicioOrden((o) => {
      if (Array.isArray(o)) {
        const filtrada = o.filter((id) => SECTION_IDS_DEFAULT.includes(id));
        setInicioOrden(filtrada);
        try {
          localStorage.setItem(inicioOrdenCacheKey, JSON.stringify(filtrada));
        } catch {}
      }
    }, () => {});
    const unsub15 = watchPushNotifConfig((cfg) => {
      setPushConfig({
        activo: cfg?.activo !== false,
        hora: typeof cfg?.hora === "string" && /^\d{2}:\d{2}$/.test(cfg.hora) ? cfg.hora : "09:00",
        pagos: cfg?.pagos !== false,
        supermercado: cfg?.supermercado !== false,
      });
    }, () => {});
    const unsub16 = watchLiquidezTarjetaConfig((cfg) => {
      const norm = normalizarConfigLiquidezTarjeta(cfg);
      setLiquidezConfig(norm);
      setLiquidezDraft(norm);
    }, () => {});
    return () => {
      unsub1();
      unsub2();
      unsub3();
      unsub4();
      unsub5();
      unsub6();
      unsub7();
      unsub8();
      unsub9();
      unsub10();
      unsub11();
      unsub12();
      unsub13();
      unsub14();
      unsub15();
      unsub16();
    };
  }, [inicioOrdenCacheKey]);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      const env = detectarEntornoPush();
      if (!cancelado) setPushEnv(env);
      if (env.isSupported) {
        const sub = await obtenerSuscripcionActual();
        if (!cancelado) {
          if (sub && env.permission === "granted") {
            setPushSubActiva(true);
            setPushModo("push");
          } else if (env.permission === "granted") {
            setPushSubActiva(false);
            setPushModo("local");
          }
        }
      } else if (!cancelado && env.permission === "granted") {
        setPushModo("local");
      }
      try {
        const status = await obtenerEstadoPushServidor();
        if (!cancelado) setPushEphemeralKeys(Boolean(status?.ephemeralKeys));
      } catch {}
    })();
    return () => {
      cancelado = true;
    };
  }, [user?.uid]);

  const actualizarConfigPush = async (patch) => {
    const next = { ...pushConfig, ...patch };
    setPushConfig(next);
    try {
      await savePushNotifConfig(next);
      await sincronizarRecordatoriosPush({
        config: next,
        eventos,
        tarjetas,
        prestamos,
        membresias,
        contratos,
        seguros,
      });
    } catch {}
  };

  const handleActivarPush = async () => {
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const res = await activarNotificacionesPush();
      setPushEnv(detectarEntornoPush());
      if (res?.mode === "local") {
        setPushSubActiva(false);
        setPushModo("local");
        setPushFeedback({
          tipo: "aviso",
          texto: res.warning || "Permiso concedido. En este acceso solo funcionan notificaciones locales.",
        });
      } else {
        setPushSubActiva(true);
        setPushModo("push");
        setPushEphemeralKeys(Boolean(res?.ephemeralKeys));
        await sincronizarRecordatoriosPush({
          config: pushConfig,
          eventos,
          tarjetas,
          prestamos,
          membresias,
          contratos,
          seguros,
        }).catch(() => {});
        setPushFeedback({
          tipo: "ok",
          texto: "Notificaciones activadas en este dispositivo. Usa «Enviar prueba» para comprobar que lleguen.",
        });
      }
    } catch (err) {
      setPushEnv(detectarEntornoPush());
      setPushFeedback({
        tipo: "error",
        texto: err?.message || "No se pudieron activar las notificaciones en este dispositivo.",
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleDesactivarPush = async () => {
    setPushBusy(true);
    setPushFeedback(null);
    try {
      await desactivarNotificacionesPush();
      setPushSubActiva(false);
      setPushModo(null);
      setPushFeedback({ tipo: "ok", texto: "Notificaciones desactivadas en este dispositivo." });
    } catch (err) {
      setPushFeedback({ tipo: "error", texto: err?.message || "No se pudo desactivar." });
    } finally {
      setPushBusy(false);
    }
  };

  const handleEnviarPruebaPush = async () => {
    setPushTesting(true);
    setPushFeedback(null);
    try {
      let subFinal = await obtenerSuscripcionActual();
      if (!subFinal && pushModo === "push") {
        const resAct = await activarNotificacionesPush();
        if (resAct?.mode === "local") {
          setPushModo("local");
        } else {
          setPushSubActiva(true);
          setPushModo("push");
          subFinal = await obtenerSuscripcionActual();
        }
      }
      const res = await enviarPushPrueba(subFinal?.endpoint || null);
      setPushFeedback({
        tipo: "ok",
        texto:
          res?.mode === "local"
            ? "Notificación local de prueba enviada en este dispositivo."
            : "Notificación de prueba enviada. Revisa tu barra de notificaciones.",
      });
    } catch (err) {
      setPushFeedback({
        tipo: "error",
        texto: err?.message || "No se pudo enviar la notificación de prueba.",
      });
    } finally {
      setPushTesting(false);
    }
  };

  useEffect(() => {
    if (showPlanesModal) {
      const unsub = watchUsuariosRegistrados(setUsuariosRegistrados, () => {});
      return () => unsub();
    }
  }, [showPlanesModal]);

  useEffect(() => {
    setDiasCobroInput(diasCobro.join(", "));
  }, [diasCobro]);

  useEffect(() => {
    if (emailConfig?.email) setEmailInput(emailConfig.email);
  }, [emailConfig]);

  useEffect(() => {
    if (accionesConfig?.apiKey) setApiKeyInput(accionesConfig.apiKey);
  }, [accionesConfig]);

  useEffect(() => {
    if (diezmoConfig?.porcentaje != null) setDiezmoPorcentaje(String(diezmoConfig.porcentaje));
  }, [diezmoConfig]);

  useEffect(() => {
    if (ahorroConfig?.porcentaje != null) setAhorroPorcentaje(String(ahorroConfig.porcentaje));
    if (ahorroConfig?.montoMinimoObligatorio != null) setAhorroMontoMinimo(String(ahorroConfig.montoMinimoObligatorio));
    if (ahorroConfig?.umbralEndeudamientoMax != null) setAhorroUmbralDeuda(String(ahorroConfig.umbralEndeudamientoMax));
  }, [ahorroConfig]);

  const handleSaveEmail = async () => {
    if (!emailInput.trim()) return;
    setSavingEmail(true);
    try {
      await saveNotifConfig(emailInput.trim());
      setSavedEmail(true);
      setTimeout(() => setSavedEmail(false), 2000);
    } finally {
      setSavingEmail(false);
    }
  };

  const handleToggleReportesEmail = async () => {
    try {
      const nuevoValor = reportesEmailConfig?.activoDiasCobro === false ? true : false;
      await saveReportesQuincenaConfig({
        email: (reporteEmailInput || reportesEmailConfig?.email || "iventuramena@gmail.com").trim(),
        activoDiasCobro: nuevoValor,
        enviarUnDiaAntes: true,
      });
      setReportesEmailConfig((prev) => ({ ...prev, activoDiasCobro: nuevoValor }));
    } catch (e) {
      console.error("Error al actualizar configuración de reportes:", e);
    }
  };

  useEffect(() => {
    if (reportesEmailConfig?.email) {
      setReporteEmailInput(reportesEmailConfig.email);
    }
  }, [reportesEmailConfig?.email]);

  const evalEnvioPrevio = useMemo(() => evaluarEnvioUnDiaAntes(diasCobro), [diasCobro]);
  const proximoPeriodo = evalEnvioPrevio?.proximoPeriodoObjetivo || null;

  useEffect(() => {
    if (!proximoPeriodo) return;
    let cancelado = false;
    const pKey = `${proximoPeriodo.year}-${proximoPeriodo.month}-${proximoPeriodo.quincena}`;
    const cargar = async () => {
      try {
        const pres =
          proximoPeriodo.year === presupuestoYear && presupuesto
            ? presupuesto
            : await getPresupuestoAnualOnce(proximoPeriodo.year);
        const chk = await getChecklistPeriodoOnce(pKey);
        if (!cancelado) {
          setProximoPresupuestoCache(pres || {});
          setProximoChecklistCache(chk || {});
        }
      } catch {
        if (!cancelado) {
          setProximoPresupuestoCache({});
          setProximoChecklistCache({});
        }
      }
    };
    cargar();
    return () => {
      cancelado = true;
    };
  }, [proximoPeriodo?.year, proximoPeriodo?.month, proximoPeriodo?.quincena, presupuestoYear, presupuesto]);

  const previewProximoPresupuesto = useMemo(() => {
    if (!proximoPeriodo) return null;
    return construirPresupuestoDetalladoQuincena({
      periodo: proximoPeriodo,
      presupuesto: proximoPresupuestoCache ?? (proximoPeriodo.year === presupuestoYear ? presupuesto : {}),
      categoriasGasto,
      prestamos,
      tarjetas,
      contratos,
      movimientos,
      eventos,
      checklist: proximoChecklistCache || {},
      diasCobro: evalEnvioPrevio.diasCobro,
      tipoCambio,
    });
  }, [
    proximoPeriodo,
    proximoPresupuestoCache,
    presupuestoYear,
    presupuesto,
    categoriasGasto,
    prestamos,
    tarjetas,
    contratos,
    movimientos,
    eventos,
    proximoChecklistCache,
    evalEnvioPrevio.diasCobro,
    tipoCambio,
  ]);

  const handleGuardarCorreoReportes = async () => {
    const emailLimpio = (reporteEmailInput || "").trim() || "iventuramena@gmail.com";
    setSavingReporteEmail(true);
    try {
      await saveReportesQuincenaConfig({
        email: emailLimpio,
        activoDiasCobro: reportesEmailConfig?.activoDiasCobro !== false,
        enviarUnDiaAntes: true,
      });
      setTestReporteFeedback({ tipo: "ok", texto: `Destinatario guardado: ${emailLimpio}` });
      setTimeout(() => setTestReporteFeedback(null), 3500);
    } catch (e) {
      setTestReporteFeedback({ tipo: "error", texto: e?.message || "No se pudo guardar el correo." });
    } finally {
      setSavingReporteEmail(false);
    }
  };

  const handleEnviarPruebaAhora = async () => {
    if (!proximoPeriodo || !previewProximoPresupuesto) return;
    const destino = (reporteEmailInput || reportesEmailConfig?.email || "iventuramena@gmail.com").trim();
    const etiqueta = formatearEtiquetaPeriodo(proximoPeriodo, evalEnvioPrevio.diasCobro);
    const totalFmt = "$" + Number(previewProximoPresupuesto.totales.total || 0).toLocaleString("es-DO", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

    const ok = await confirm(
      `¿Deseas enviar ahora un correo de prueba con lo presupuestado para "${etiqueta}" (${previewProximoPresupuesto.items.length} partidas · ${totalFmt}) a ${destino} vía Gmail?`,
      { confirmLabel: "Enviar prueba ahora" }
    );
    if (!ok) return;

    setSendingTestReporte(true);
    setTestReporteFeedback(null);
    try {
      const token = await getOrRequestGmailAccessToken(false);
      const subject = construirAsuntoPresupuestoQuincena({
        periodo: proximoPeriodo,
        total: previewProximoPresupuesto.totales.total,
        itemsCount: previewProximoPresupuesto.items.length,
        fechaCobro: evalEnvioPrevio.proximaFechaCobro,
        diasCobro: evalEnvioPrevio.diasCobro,
      });
      const htmlBody = generarHtmlDashboardEmail({
        periodo: proximoPeriodo,
        items: previewProximoPresupuesto.items,
        totales: previewProximoPresupuesto.totales,
        resumenPorMetodo: previewProximoPresupuesto.resumenPorMetodo,
        diasCobro: evalEnvioPrevio.diasCobro,
        userEmail: destino,
        fechaCobro: evalEnvioPrevio.proximaFechaCobro,
      });

      const res = await enviarReportePorGmail({
        accessToken: token,
        to: destino,
        subject,
        htmlBody,
      });

      await registrarEnvioReporteEmail({
        fecha: new Date().toISOString(),
        quincena: proximoPeriodo.quincena,
        year: proximoPeriodo.year,
        month: proximoPeriodo.month,
        periodoKey: `${proximoPeriodo.year}-${proximoPeriodo.month}-${proximoPeriodo.quincena}`,
        total: previewProximoPresupuesto.totales.total,
        pendiente: previewProximoPresupuesto.totales.pendiente,
        itemsCount: previewProximoPresupuesto.items.length,
        messageId: res?.id || "enviado",
        destinatario: destino,
        origen: "manual-config-test",
      });

      setTestReporteFeedback({
        tipo: "ok",
        texto: `Correo enviado a ${destino} con ${previewProximoPresupuesto.items.length} partidas (${totalFmt}).`,
      });
    } catch (e) {
      clearCachedGmailAccessToken();
      setTestReporteFeedback({
        tipo: "error",
        texto: e?.message || "No se pudo enviar el correo de prueba por Gmail.",
      });
    } finally {
      setSendingTestReporte(false);
    }
  };

  const previewHtmlReporte = useMemo(() => {
    if (!mostrarPreviewReporte || !proximoPeriodo || !previewProximoPresupuesto) return "";
    const destino = (reporteEmailInput || reportesEmailConfig?.email || "iventuramena@gmail.com").trim();
    return generarHtmlDashboardEmail({
      periodo: proximoPeriodo,
      items: previewProximoPresupuesto.items,
      totales: previewProximoPresupuesto.totales,
      resumenPorMetodo: previewProximoPresupuesto.resumenPorMetodo,
      diasCobro: evalEnvioPrevio.diasCobro,
      userEmail: destino,
      fechaCobro: evalEnvioPrevio.proximaFechaCobro,
    });
  }, [
    mostrarPreviewReporte,
    proximoPeriodo,
    previewProximoPresupuesto,
    reporteEmailInput,
    reportesEmailConfig?.email,
    evalEnvioPrevio.diasCobro,
    evalEnvioPrevio.proximaFechaCobro,
  ]);

  const [pruebaEfectivoTexto, setPruebaEfectivoTexto] = useState("");
  const handleProbarEfectivo = async () => {
    // En iPhone el permiso debe pedirse directo desde el toque, antes de cualquier espera.
    let permiso = typeof Notification === "undefined" ? "unsupported" : Notification.permission;
    if (permiso === "default") permiso = await Notification.requestPermission();
    const efectivo = simularEfectivoProximoCobro({
      diasCobro, presupuesto, presupuestoYear, checklistTodos, categoriasGasto, prestamos, tarjetas,
      contratos, eventos, movimientos, renovaciones, seguros, entidades, products, fuentesIngreso, ingresosPuntuales, tipoCambio,
    });
    if (!efectivo) {
      setPruebaEfectivoTexto("No hay gastos en efectivo pendientes en las próximas quincenas.");
      return;
    }
    const total = `RD$${efectivo.total.toLocaleString("es")}`;
    const fecha = efectivo.fechaCobro.split("-").reverse().join("/");
    let enDispositivo = false;
    if (permiso === "granted") {
      try {
        await mostrarNotificacionLocal({
          title: `Prueba · Saca ${total} en efectivo`,
          body: efectivo.partidas.map((x) => `${x.nombre} RD$${x.monto.toLocaleString("es")}`).join(" · "),
          url: "./?tab=checklist-pagos",
          tag: "smart-finance-prueba-efectivo",
        });
        enDispositivo = true;
      } catch {}
    }
    setPruebaEfectivoTexto(
      `Como si fuera ${fecha}: saca ${total} en efectivo. Míralo en la campana${
        enDispositivo ? " y en las notificaciones de este dispositivo." : ". Este dispositivo no dio permiso para mostrar notificaciones."
      }`
    );
  };

  const handleProbarColaAutomatica = async () => {
    if (!proximoPeriodo || !previewProximoPresupuesto) return;
    const destino = (reporteEmailInput || reportesEmailConfig?.email || "iventuramena@gmail.com").trim();
    const totalFmt = "$" + Number(previewProximoPresupuesto.totales.total || 0).toLocaleString("es-DO", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

    setSendingAutoTestReporte(true);
    setTestReporteFeedback(null);
    try {
      const subject = `[PRUEBA] ` + construirAsuntoPresupuestoQuincena({
        periodo: proximoPeriodo,
        total: previewProximoPresupuesto.totales.total,
        itemsCount: previewProximoPresupuesto.items.length,
        fechaCobro: evalEnvioPrevio.proximaFechaCobro,
        diasCobro: evalEnvioPrevio.diasCobro,
      });
      const htmlBody = generarHtmlDashboardEmail({
        periodo: proximoPeriodo,
        items: previewProximoPresupuesto.items,
        totales: previewProximoPresupuesto.totales,
        resumenPorMetodo: previewProximoPresupuesto.resumenPorMetodo,
        diasCobro: evalEnvioPrevio.diasCobro,
        userEmail: destino,
        fechaCobro: evalEnvioPrevio.proximaFechaCobro,
      });

      const testEnvioKey = `prueba_${Date.now()}_${proximoPeriodo.year}-${proximoPeriodo.month}-${proximoPeriodo.quincena}`;
      const resQueue = await encolarCorreoPresupuestoQuincena({
        envioKey: testEnvioKey,
        to: destino,
        subject,
        html: htmlBody,
        periodo: proximoPeriodo,
        fechaCobro: evalEnvioPrevio.proximaFechaCobro,
        total: previewProximoPresupuesto.totales.total,
        pendiente: previewProximoPresupuesto.totales.pendiente,
        itemsCount: previewProximoPresupuesto.items.length,
        origen: "manual-prueba-cola",
      });

      let serverProvider = null;
      try {
        const srvRes = await fetch("/api/notificaciones/enviar-reporte", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            to: destino,
            subject,
            htmlBody,
            periodo: proximoPeriodo,
          }),
        });
        if (srvRes.ok) {
          const srvData = await srvRes.json().catch(() => ({}));
          serverProvider = srvData?.provider || null;
        }
      } catch {
        // Ignorar si corre sin servidor backend local
      }

      const detalleCanal = serverProvider && serverProvider !== "sistema-generico"
        ? `Despachado vía ${serverProvider} y encolado en Firebase (${resQueue?.docId}).`
        : `Encolado en Firebase mail (${resQueue?.docId}) y procesado por el servidor.`;

      setTestReporteFeedback({
        tipo: "ok",
        texto: `Prueba completada para ${destino} (${previewProximoPresupuesto.items.length} partidas · ${totalFmt}). ${detalleCanal}`,
      });
    } catch (e) {
      setTestReporteFeedback({
        tipo: "error",
        texto: e?.message || "No se pudo ejecutar la prueba de la cola automática.",
      });
    } finally {
      setSendingAutoTestReporte(false);
    }
  };

  const handleToggleWhatsapp = async () => {
    setSavingWhatsapp(true);
    try {
      const nuevoActivo = !(whatsappConfig?.activo !== false);
      await saveWhatsappNotifConfig({ activo: nuevoActivo });
      setWhatsappConfig((prev) => ({ ...(prev || {}), activo: nuevoActivo }));
    } catch (e) {
      console.error("Error al actualizar configuración de WhatsApp:", e);
    } finally {
      setSavingWhatsapp(false);
    }
  };

  const handleGuardarTelefonoEntidad = async (entidad) => {
    const valor = telefonosEntidad[entidad.docId] !== undefined ? telefonosEntidad[entidad.docId] : (entidad.phone || "");
    setGuardandoTelId(entidad.docId);
    try {
      await updateEntidad(entidad.docId, { phone: valor.trim() });
      setGuardadoTelId(entidad.docId);
      setTimeout(() => setGuardadoTelId(null), 2500);
    } catch (e) {
      console.error("Error al guardar teléfono de entidad:", e);
    } finally {
      setGuardandoTelId(null);
    }
  };

  const handleTogglePrestamoWhatsapp = async (prestamo) => {
    try {
      await updatePrestamo(prestamo.id, { notificarWhatsapp: !prestamo.notificarWhatsapp });
    } catch (e) {
      console.error("Error al cambiar notificación de préstamo:", e);
    }
  };

  const handleSaveApiKey = async () => {
    if (!apiKeyInput.trim()) return;
    setSavingKey(true);
    try {
      await saveAccionesConfig(apiKeyInput.trim());
      setSavedKey(true);
      setTimeout(() => setSavedKey(false), 2000);
    } finally {
      setSavingKey(false);
    }
  };

  const handleToggleDiezmo = async () => {
    setSavingDiezmo(true);
    try {
      await saveDiezmoConfig({ activo: !diezmoConfig?.activo, porcentaje: parseFloat(diezmoPorcentaje) || 10 });
    } finally {
      setSavingDiezmo(false);
    }
  };

  const handleToggleIntegracionCorreo = async () => {
    setSavingIntegracionCorreo(true);
    try {
      await saveIntegracionCorreoConfig({
        activo: !integracionCorreoConfig?.activo,
        tarjetas: integracionCorreoConfig?.tarjetas || [],
      });
    } finally {
      setSavingIntegracionCorreo(false);
    }
  };

  const handleGuardarTarjetasHabilitadas = async () => {
    setSavingIntegracionCorreo(true);
    try {
      const lista = tarjetasHabilitadasInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await saveIntegracionCorreoConfig({ activo: integracionCorreoConfig?.activo !== false, tarjetas: lista });
    } finally {
      setSavingIntegracionCorreo(false);
    }
  };

  const handleSaveDiezmoPorcentaje = async () => {
    setSavingDiezmo(true);
    try {
      await saveDiezmoConfig({ activo: !!diezmoConfig?.activo, porcentaje: parseFloat(diezmoPorcentaje) || 10 });
    } finally {
      setSavingDiezmo(false);
    }
  };

  const handleSaveFechaNacimiento = async () => {
    setSavingFechaNacimiento(true);
    setSavedFechaNacimiento(false);
    try {
      await savePerfilPersonal({ fechaNacimiento: fechaNacimientoInput || null });
      setSavedFechaNacimiento(true);
      setTimeout(() => setSavedFechaNacimiento(false), 2000);
    } finally {
      setSavingFechaNacimiento(false);
    }
  };

  const handleToggleActualizacionPrecios = async () => {
    setSavingActualizacionPrecios(true);
    try {
      await saveActualizacionPreciosAutoConfig({ activo: !actualizacionPreciosConfig.activo, frecuencia: actualizacionPreciosConfig.frecuencia || "semanal" });
    } finally {
      setSavingActualizacionPrecios(false);
    }
  };

  const handleChangeFrecuenciaPrecios = async (frecuencia) => {
    setSavingActualizacionPrecios(true);
    try {
      await saveActualizacionPreciosAutoConfig({ activo: !!actualizacionPreciosConfig.activo, frecuencia });
    } finally {
      setSavingActualizacionPrecios(false);
    }
  };

  const mostrarAvisoAhorro = (txt) => {
    setAhorroAviso(txt);
    setTimeout(() => setAhorroAviso((prev) => (prev === txt ? null : prev)), 4500);
  };

  const payloadAhorroActual = (overrides = {}) => ({
    activo: !!ahorroConfig?.activo,
    porcentaje: parseFloat(ahorroPorcentaje) || 10,
    condicionadoADeuda: ahorroConfig?.condicionadoADeuda !== false,
    obligatorio: !!ahorroConfig?.obligatorio,
    montoMinimoObligatorio: Math.max(parseFloat(ahorroMontoMinimo) || MONTO_MINIMO_AHORRO_DEFAULT, 0),
    umbralEndeudamientoMax: Math.min(Math.max(parseFloat(ahorroUmbralDeuda) || UMBRAL_ENDEUDAMIENTO_DEFAULT, 5), 90),
    priorizarDeudasSobreUmbral: ahorroConfig?.priorizarDeudasSobreUmbral !== false,
    ...overrides,
  });

  const handleToggleAhorro = async () => {
    setSavingAhorro(true);
    try {
      await saveAhorroAutoConfig(payloadAhorroActual({ activo: !ahorroConfig?.activo }));
    } finally {
      setSavingAhorro(false);
    }
  };

  const handleSaveAhorroPorcentaje = async () => {
    setSavingAhorro(true);
    try {
      await saveAhorroAutoConfig(payloadAhorroActual());
    } finally {
      setSavingAhorro(false);
    }
  };

  const handleToggleCondicionado = async () => {
    setSavingAhorro(true);
    try {
      await saveAhorroAutoConfig(
        payloadAhorroActual({ condicionadoADeuda: !(ahorroConfig?.condicionadoADeuda !== false) })
      );
    } finally {
      setSavingAhorro(false);
    }
  };

  const abrirVerificacionCodigo = (accionLabel, onVerified) => {
    setOtpInput("");
    setOtpEnviado(false);
    setOtpError(null);
    setOtpInfo(null);
    setOtpModal({ accionLabel, onVerified });
  };

  const handleEnviarCodigoOtp = async () => {
    const emailDestino = (user?.email || "").trim().toLowerCase();
    if (!emailDestino) {
      setOtpError("No hay un correo registrado en tu cuenta para enviar el código.");
      return;
    }
    setOtpError(null);
    setOtpInfo(null);
    setOtpEnviando(true);
    try {
      let token = getCachedGmailAccessToken();
      if (!token) {
        try {
          token = await getOrRequestGmailAccessToken(false);
        } catch (authErr) {
          const code = authErr?.code || "";
          if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
            setOtpEnviando(false);
            return;
          }
          // Si no se autoriza Gmail, intentamos sin token por si el servidor tiene RESEND_API_KEY
          token = null;
        }
      }
      const headers = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch("/api/seguridad/codigo-ahorro/enviar", {
        method: "POST",
        headers,
        body: JSON.stringify({
          email: emailDestino,
          accion: otpModal?.accionLabel || "desactivar el ahorro obligatorio",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.code === "GMAIL_TOKEN_EXPIRED") {
          clearCachedGmailAccessToken();
        }
        setOtpError(data?.error || "No se pudo enviar el código de verificación.");
        return;
      }
      setOtpEnviado(true);
      setOtpInfo(`Enviamos un código de 6 dígitos a ${emailDestino}. Revisa tu bandeja de entrada (o spam).`);
    } catch (err) {
      setOtpError(err?.message || "No se pudo conectar con el servidor para enviar el código.");
    } finally {
      setOtpEnviando(false);
    }
  };

  const handleVerificarCodigoOtp = async (e) => {
    e.preventDefault();
    const emailDestino = (user?.email || "").trim().toLowerCase();
    const codigo = otpInput.replace(/\D/g, "").trim();
    if (codigo.length !== 6) {
      setOtpError("Ingresa los 6 dígitos del código.");
      return;
    }
    setOtpError(null);
    setOtpVerificando(true);
    try {
      const res = await fetch("/api/seguridad/codigo-ahorro/verificar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailDestino, codigo }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.valid) {
        setOtpError(data?.error || "Código incorrecto.");
        return;
      }
      const fn = otpModal?.onVerified;
      setOtpModal(null);
      setOtpInput("");
      if (fn) await fn();
    } catch (err) {
      setOtpError(err?.message || "Error al verificar el código.");
    } finally {
      setOtpVerificando(false);
    }
  };

  const handleToggleAhorroObligatorio = async () => {
    const yaActivo = !!ahorroConfig?.obligatorio;
    if (yaActivo) {
      abrirVerificacionCodigo("desactivar el ahorro obligatorio", async () => {
        setSavingAhorro(true);
        try {
          await saveAhorroAutoConfig(payloadAhorroActual({ obligatorio: false }));
          mostrarAvisoAhorro("Ahorro obligatorio desactivado.");
        } finally {
          setSavingAhorro(false);
        }
      });
      return;
    }
    setSavingAhorro(true);
    try {
      const montoGuardar = Math.max(parseFloat(ahorroMontoMinimo) || MONTO_MINIMO_AHORRO_DEFAULT, 1);
      await saveAhorroAutoConfig(payloadAhorroActual({ obligatorio: true, montoMinimoObligatorio: montoGuardar }));
      mostrarAvisoAhorro(`Ahorro obligatorio activado (mínimo RD$ ${Math.round(montoGuardar).toLocaleString("es")}).`);
    } finally {
      setSavingAhorro(false);
    }
  };

  const handleGuardarMontoMinimo = async () => {
    const nuevo = Math.max(parseFloat(ahorroMontoMinimo) || 0, 0);
    const actual = Number(ahorroConfig?.montoMinimoObligatorio ?? MONTO_MINIMO_AHORRO_DEFAULT);
    if (ahorroConfig?.obligatorio && nuevo < actual) {
      abrirVerificacionCodigo(`reducir el ahorro mínimo a RD$ ${Math.round(nuevo).toLocaleString("es")}`, async () => {
        setSavingAhorro(true);
        try {
          await saveAhorroAutoConfig(payloadAhorroActual({ montoMinimoObligatorio: nuevo }));
          mostrarAvisoAhorro("Monto mínimo actualizado.");
        } finally {
          setSavingAhorro(false);
        }
      });
      setAhorroMontoMinimo(String(actual));
      return;
    }
    setSavingAhorro(true);
    try {
      await saveAhorroAutoConfig(payloadAhorroActual({ montoMinimoObligatorio: nuevo }));
      mostrarAvisoAhorro("Monto mínimo guardado.");
    } finally {
      setSavingAhorro(false);
    }
  };

  const handleGuardarUmbralDeuda = async () => {
    const nuevo = Math.min(Math.max(parseFloat(ahorroUmbralDeuda) || UMBRAL_ENDEUDAMIENTO_DEFAULT, 5), 90);
    setAhorroUmbralDeuda(String(nuevo));
    setSavingAhorro(true);
    try {
      await saveAhorroAutoConfig(payloadAhorroActual({ umbralEndeudamientoMax: nuevo }));
      mostrarAvisoAhorro(`Límite de endeudamiento guardado (${nuevo}%).`);
    } finally {
      setSavingAhorro(false);
    }
  };

  const handleTogglePriorizarDeudas = async () => {
    const yaActivo = ahorroConfig?.priorizarDeudasSobreUmbral !== false;
    setSavingAhorro(true);
    try {
      await saveAhorroAutoConfig(payloadAhorroActual({ priorizarDeudasSobreUmbral: !yaActivo }));
    } finally {
      setSavingAhorro(false);
    }
  };

  const toggleCategoriaPuntos = async (nombre) => {
    const catObj = (categoriasGasto || []).find((c) => c.nombre === nombre);
    if (!categoriasPuntos.includes(nombre) && esCategoriaNoEsencial(catObj, nombre)) {
      return;
    }
    setSavingCategoriasPuntos(true);
    try {
      const nuevaLista = categoriasPuntos.includes(nombre)
        ? categoriasPuntos.filter((n) => n !== nombre)
        : [...categoriasPuntos, nombre];
      await saveCategoriasPuntosConfig(nuevaLista);
    } finally {
      setSavingCategoriasPuntos(false);
    }
  };

  const handleGuardarDiasCobro = async () => {
    setDiasCobroError(null);
    const dias = diasCobroInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => parseInt(s, 10));
    if (dias.some((d) => !Number.isFinite(d) || d < 1 || d > 31)) {
      setDiasCobroError("Cada día debe ser un número entre 1 y 31");
      return;
    }
    setSavingDiasCobro(true);
    try {
      await saveDiasCobroConfig(dias);
    } catch (err) {
      setDiasCobroError(err.message || String(err));
    } finally {
      setSavingDiasCobro(false);
    }
  };

  const previewLiquidezTarjetas = useMemo(
    () =>
      evaluarResumenLiquidezTarjetasHoy({
        tarjetas,
        movimientos,
        fuentesIngreso,
        ingresosPuntuales,
        ingresosReportados,
        vacaciones,
        presupuesto,
        presupuestoYear,
        categoriasGasto,
        prestamos,
        contratos,
        eventos,
        metasAhorro,
        renovaciones,
        diezmoConfig,
        cuentas,
        entidades,
        ordenesCompra,
        products,
        checklistTodos,
        diasCobro,
        tipoCambio,
        config: liquidezDraft,
      }),
    [
      tarjetas,
      movimientos,
      fuentesIngreso,
      ingresosPuntuales,
      ingresosReportados,
      vacaciones,
      presupuesto,
      presupuestoYear,
      categoriasGasto,
      prestamos,
      contratos,
      eventos,
      metasAhorro,
      renovaciones,
      diezmoConfig,
      cuentas,
      entidades,
      ordenesCompra,
      products,
      checklistTodos,
      diasCobro,
      tipoCambio,
      liquidezDraft,
    ]
  );

  const handleGuardarLiquidezTarjeta = async (overrides = null) => {
    setLiquidezError(null);
    setSavingLiquidez(true);
    setSavedLiquidez(false);
    try {
      const next = normalizarConfigLiquidezTarjeta({
        ...liquidezDraft,
        ...(overrides || {}),
      });
      await saveLiquidezTarjetaConfig(next);
      setLiquidezConfig(next);
      setLiquidezDraft(next);
      setSavedLiquidez(true);
      setTimeout(() => setSavedLiquidez(false), 2400);
    } catch (err) {
      setLiquidezError(err?.message || "No se pudo guardar la configuración.");
    } finally {
      setSavingLiquidez(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 520 }}>
      <Section icon={UserIcon} title="Cuenta">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            <UserAvatar
              config={perfilPersonal?.avatarConfig || liveAvatarConfig}
              size={48}
              alt={user?.displayName || user?.email || "Mi avatar"}
              style={{ border: "1.5px solid var(--line)" }}
            />
            <div style={{ minWidth: 0 }}>
              {user?.displayName && <div style={{ fontSize: 13.5, fontWeight: 600 }}>{user.displayName}</div>}
              <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>{user?.email}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAvatarEditor(true)}
            style={{
              padding: "7px 12px",
              fontSize: 12,
              fontWeight: 600,
              background: "var(--paper)",
              color: "var(--ink)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            Editar avatar
          </button>
        </div>
        <AvatarEditorModal
          isOpen={showAvatarEditor}
          initialConfig={perfilPersonal?.avatarConfig || liveAvatarConfig}
          onClose={() => setShowAvatarEditor(false)}
          onSaved={(nextCfg) => setPerfilPersonal((prev) => ({ ...(prev || {}), avatarConfig: nextCfg }))}
        />
        <button
          onClick={async () => {
            if (await confirm("¿Cerrar sesión?", { confirmLabel: "Cerrar sesión", danger: false })) onSignOut();
          }}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            marginTop: 14,
            padding: "8px 14px",
            fontSize: 12.5,
            fontWeight: 500,
            background: "var(--stamp-bg)",
            color: "var(--stamp)",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          <LogOut size={13} /> Cerrar sesión
        </button>
      </Section>

      <Section icon={Heart} title="Plan de Cuenta & Finanzas en Pareja">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ maxWidth: 360 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)" }}>
                {planActual?.planId === "duo" ? "Plan Dúo Activo" : planActual?.planId === "familiar" ? "Plan Familiar Activo" : "Plan Individual"}
              </span>
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 12,
                  background: planActual?.planId === "duo" ? "rgba(139, 92, 246, 0.16)" : "var(--sage-bg)",
                  color: planActual?.planId === "duo" ? "#8b5cf6" : "var(--sage)",
                  border: `1px solid ${planActual?.planId === "duo" ? "#8b5cf6" : "var(--sage)"}`,
                }}
              >
                {planActual?.planId === "duo" ? "2 Cuentas Compartidas" : "1 Cuenta"}
              </span>
            </div>
            <p style={{ fontSize: 12, color: "var(--ink-soft)", margin: "4px 0 0", lineHeight: 1.45 }}>
              {planActual?.planId === "duo"
                ? "Tienes el Plan Dúo habilitado. Puedes asociar a tu pareja para registrar y ver finanzas juntos."
                : "Gestionas tus finanzas de manera individual. Cambia al Plan Dúo para agregar a tu pareja."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPlanesModal(true)}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              background: planActual?.planId === "duo" ? "linear-gradient(135deg, #8b5cf6, #7c3aed)" : "var(--ink)",
              color: "#fff",
              border: "none",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              boxShadow: planActual?.planId === "duo" ? "0 2px 8px rgba(139, 92, 246, 0.3)" : "none",
            }}
          >
            <Heart size={14} fill="#fff" />
            {planActual?.planId === "duo" ? "Administrar Pareja & Plan" : "Ver Planes / Plan Dúo"}
          </button>
        </div>
      </Section>

      <Section icon={UserIcon} title="Perfil personal">
        <div>
          <label style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "block", marginBottom: 4 }}>Fecha de nacimiento</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              type="date"
              value={fechaNacimientoInput}
              onChange={(e) => setFechaNacimientoInput(e.target.value)}
              style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <button
              onClick={handleSaveFechaNacimiento}
              disabled={savingFechaNacimiento}
              style={{ padding: "8px 14px", fontSize: 12.5, fontWeight: 600, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: savingFechaNacimiento ? "wait" : "pointer", whiteSpace: "nowrap" }}
            >
              {savingFechaNacimiento ? "Guardando…" : savedFechaNacimiento ? "✓ Guardado" : "Guardar"}
            </button>
          </div>
          <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 6, lineHeight: 1.5 }}>
            Se usa para calcular tu edad automáticamente en Salud, en vez de tener que escribirla a mano.
          </div>
        </div>
      </Section>

      <Section icon={LineChart} title="Actualización automática de precios">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <div style={{ fontSize: 12.5 }}>
            {actualizacionPreciosConfig.activo ? "Activa" : "Desactivada"}
          </div>
          <button
            onClick={handleToggleActualizacionPrecios}
            disabled={savingActualizacionPrecios}
            style={{
              padding: "6px 14px",
              fontSize: 12,
              fontWeight: 600,
              background: actualizacionPreciosConfig.activo ? "var(--sage)" : "var(--line)",
              color: actualizacionPreciosConfig.activo ? "#fff" : "var(--ink-soft)",
              border: "none",
              borderRadius: 8,
              cursor: savingActualizacionPrecios ? "wait" : "pointer",
            }}
          >
            {actualizacionPreciosConfig.activo ? "Desactivar" : "Activar"}
          </button>
        </div>
        <label style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "block", marginBottom: 4 }}>Frecuencia</label>
        <select
          value={actualizacionPreciosConfig.frecuencia || "semanal"}
          onChange={(e) => handleChangeFrecuenciaPrecios(e.target.value)}
          disabled={!actualizacionPreciosConfig.activo || savingActualizacionPrecios}
          style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          <option value="diario">Diario</option>
          <option value="semanal">Semanal</option>
          <option value="mensual">Mensual</option>
        </select>
        <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 8, lineHeight: 1.5 }}>
          Revisa automáticamente los productos que importaste desde una URL (Catálogo → Importar desde URL) y actualiza su precio si cambió. Corre en segundo plano, no necesitas tener la app abierta.
        </div>
        {actualizacionPreciosConfig.ultimoResultado && (
          <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 6 }}>
            Última corrida: {actualizacionPreciosConfig.ultimoResultado.actualizados} precio(s) actualizado(s) de {actualizacionPreciosConfig.ultimoResultado.total} revisado(s).
          </div>
        )}
      </Section>

      <Section icon={theme === "light" ? Sun : Moon} title="Modo de apariencia">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12, lineHeight: 1.5 }}>
          Cambia entre Modo oscuro (negro mate) y Modo normal.
        </div>
        <ThemeSelector currentTheme={theme} onSelectTheme={onSelectTheme || onToggleTheme} />
      </Section>

      <Section icon={LayoutGrid} title="Módulos de Inicio">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 14, lineHeight: 1.5 }}>
          Elige qué tarjetas mostrar u ocultar en tu pantalla principal, o restablece el orden y diseño predeterminados.
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
          {SECTION_IDS_DEFAULT.map((modId) => {
            const info = MODULOS_INFO[modId] || { nombre: modId, descripcion: "", icon: LayoutGrid };
            const Icon = info.icon;
            const activo = inicioOrden.includes(modId);
            return (
              <div
                key={modId}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: activo ? "var(--paper)" : "transparent",
                  border: activo ? "1px solid var(--line)" : "1px dashed var(--line-soft)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 8,
                      background: activo ? "var(--sage-bg)" : "var(--paper)",
                      color: activo ? "var(--sage)" : "var(--ink-soft)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      border: "1px solid var(--line-soft)",
                    }}
                  >
                    <Icon size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: activo ? "var(--ink)" : "var(--ink-soft)" }}>
                      {info.nombre}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)", lineHeight: 1.35, marginTop: 1 }}>
                      {info.descripcion}
                    </div>
                  </div>
                </div>
                <Switch checked={activo} onChange={() => handleToggleModuloInicio(modId)} />
              </div>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
          <button
            type="button"
            onClick={() => persistirInicioOrden(SECTION_IDS_DEFAULT)}
            style={{
              padding: "7px 14px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              background: "var(--paper)",
              border: "1px solid var(--line)",
              color: "var(--ink)",
              cursor: "pointer",
            }}
          >
            Mostrar todos
          </button>
          <button
            type="button"
            onClick={handleRestablecerInicio}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 14px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              background: "var(--paper)",
              border: "1px solid var(--line)",
              color: "var(--ink-soft)",
              cursor: "pointer",
            }}
          >
            <RefreshCw size={12} /> Restablecer orden y diseño
          </button>
          {inicioResetOk && (
            <span style={{ fontSize: 11.5, color: "var(--sage)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Check size={12} /> Restablecido
            </span>
          )}
        </div>
      </Section>

      <Section icon={Bell} title="Notificaciones en el móvil (Push)">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 4, display: "flex", alignItems: "center", gap: 6 }}>
                <Smartphone size={14} />
                {pushSubActiva
                  ? "Activas en este dispositivo"
                  : pushModo === "local"
                    ? "Permiso activo (modo local)"
                    : pushEnv.permission === "denied"
                      ? "Bloqueadas en ajustes del dispositivo"
                      : "Sin activar en este dispositivo"}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)", lineHeight: 1.5 }}>
                Recibe recordatorios en tu iPhone, Android o computadora incluso con la app cerrada (pagos próximos y compras agendadas).
              </div>
            </div>
            <span
              className="despensa-mono"
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                padding: "3px 9px",
                borderRadius: 999,
                background: pushSubActiva
                  ? "var(--sage-bg)"
                  : pushModo === "local"
                    ? "var(--amber-bg)"
                    : pushEnv.permission === "denied"
                      ? "var(--stamp-bg)"
                      : "var(--line-soft)",
                color: pushSubActiva
                  ? "var(--sage)"
                  : pushModo === "local"
                    ? "var(--amber)"
                    : pushEnv.permission === "denied"
                      ? "var(--stamp)"
                      : "var(--ink-soft)",
                whiteSpace: "nowrap",
              }}
            >
              {pushSubActiva ? "Conectado" : pushModo === "local" ? "Solo local" : pushEnv.permission === "denied" ? "Bloqueado" : "Inactivo"}
            </span>
          </div>

          {pushEnv.isIOS && !pushEnv.isStandalone && (
            <div
              style={{
                fontSize: 12,
                lineHeight: 1.5,
                padding: "10px 12px",
                borderRadius: 9,
                background: "rgba(59, 130, 246, 0.1)",
                border: "1px solid rgba(59, 130, 246, 0.35)",
                color: "var(--ink)",
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
              }}
            >
              <Share size={15} style={{ color: "#2563eb", flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>En iPhone / iPad (iOS 16.4+):</strong> toca el botón <strong>Compartir</strong> en Safari, elige <strong>Agregar a pantalla de inicio</strong>, abre la app desde ese ícono y vuelve aquí para activarlas.
              </div>
            </div>
          )}

          {!pushEnv.isSupported && !(pushEnv.isIOS && !pushEnv.isStandalone) && (
            <div style={{ fontSize: 12, color: "var(--amber)", lineHeight: 1.5 }}>
              Este navegador no admite notificaciones push en segundo plano.
            </div>
          )}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {!pushSubActiva && pushModo !== "local" ? (
              <button
                type="button"
                onClick={handleActivarPush}
                disabled={pushBusy || (!pushEnv.isSupported)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 14px",
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: "var(--sage)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  cursor: pushBusy || !pushEnv.isSupported ? "not-allowed" : "pointer",
                  opacity: pushBusy || !pushEnv.isSupported ? 0.65 : 1,
                }}
              >
                {pushBusy ? <Loader2 size={14} className="spin" /> : <Bell size={14} />}
                {pushBusy ? "Activando…" : "Activar en este dispositivo"}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleEnviarPruebaPush}
                  disabled={pushTesting}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "8px 14px",
                    fontSize: 12.5,
                    fontWeight: 600,
                    background: "var(--ink)",
                    color: "var(--paper)",
                    border: "none",
                    borderRadius: 8,
                    cursor: pushTesting ? "not-allowed" : "pointer",
                  }}
                >
                  {pushTesting ? <Loader2 size={14} className="spin" /> : <Send size={13} />}
                  {pushTesting ? "Enviando…" : "Enviar notificación de prueba"}
                </button>
                {pushModo === "local" && (
                  <button
                    type="button"
                    onClick={handleActivarPush}
                    disabled={pushBusy}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 12px",
                      fontSize: 12.5,
                      fontWeight: 500,
                      background: "transparent",
                      color: "var(--sage)",
                      border: "1px solid var(--sage)",
                      borderRadius: 8,
                      cursor: pushBusy ? "not-allowed" : "pointer",
                    }}
                  >
                    <RefreshCw size={13} />
                    Reintentar conexión Push
                  </button>
                )}
                {pushSubActiva && (
                  <button
                    type="button"
                    onClick={handleDesactivarPush}
                    disabled={pushBusy}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 12px",
                      fontSize: 12.5,
                      fontWeight: 500,
                      background: "transparent",
                      color: "var(--ink-soft)",
                      border: "1px solid var(--line)",
                      borderRadius: 8,
                      cursor: pushBusy ? "not-allowed" : "pointer",
                    }}
                  >
                    <BellOff size={13} />
                    Desactivar
                  </button>
                )}
              </>
            )}
          </div>

          {pushFeedback && (
            <div
              style={{
                fontSize: 12,
                lineHeight: 1.45,
                padding: "8px 11px",
                borderRadius: 8,
                background:
                  pushFeedback.tipo === "ok"
                    ? "var(--sage-bg)"
                    : pushFeedback.tipo === "aviso"
                      ? "var(--amber-bg)"
                      : "var(--stamp-bg)",
                color:
                  pushFeedback.tipo === "ok"
                    ? "var(--sage)"
                    : pushFeedback.tipo === "aviso"
                      ? "var(--amber)"
                      : "var(--stamp)",
              }}
            >
              {pushFeedback.texto}
            </div>
          )}

          <div style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 12 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>Efectivo para la quincena</div>
            <div style={{ fontSize: 11.5, color: "var(--ink-soft)", margin: "2px 0 8px" }}>
              Simula el próximo día de cobro con tus montos reales. No guarda nada.
            </div>
            <button
              type="button"
              onClick={handleProbarEfectivo}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", fontSize: 12.5, fontWeight: 600, background: "transparent", color: "var(--sage)", border: "1px solid var(--sage)", borderRadius: 8, cursor: "pointer" }}
            >
              <Bell size={13} /> Probar aviso de efectivo
            </button>
            {pruebaEfectivoTexto && (
              <div role="status" style={{ fontSize: 12, marginTop: 8, color: "var(--sage)", lineHeight: 1.45 }}>{pruebaEfectivoTexto}</div>
            )}
          </div>

          <div style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>Recordatorios diarios automáticos</div>
                <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>Envía un resumen cuando hay avisos para hoy o mañana.</div>
              </div>
              <Switch
                checked={pushConfig.activo !== false}
                onChange={(val) => actualizarConfigPush({ activo: val })}
              />
            </div>

            {pushConfig.activo !== false && (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <span style={{ fontSize: 12.5 }}>Pagos próximos (tarjetas, préstamos, contratos y seguros)</span>
                  <Switch
                    checked={pushConfig.pagos !== false}
                    onChange={(val) => actualizarConfigPush({ pagos: val })}
                  />
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <span style={{ fontSize: 12.5 }}>Compras agendadas en el supermercado</span>
                  <Switch
                    checked={pushConfig.supermercado !== false}
                    onChange={(val) => actualizarConfigPush({ supermercado: val })}
                  />
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <span style={{ fontSize: 12.5 }}>Hora preferida del resumen</span>
                  <input
                    type="time"
                    value={pushConfig.hora || "09:00"}
                    onChange={(e) => actualizarConfigPush({ hora: e.target.value || "09:00" })}
                    style={{
                      padding: "5px 9px",
                      fontSize: 12.5,
                      border: "1px solid var(--line)",
                      borderRadius: 7,
                      background: "var(--card)",
                      color: "var(--ink)",
                    }}
                  />
                </div>
              </>
            )}
          </div>

          {pushEphemeralKeys && (
            <div style={{ fontSize: 11, color: "var(--ink-soft)", lineHeight: 1.45 }}>
              Nota: en este entorno las claves de envío son temporales. Si el servidor se reinicia, solo abre la app para volver a sincronizar tu dispositivo o configura las claves permanentes en los secretos del entorno.
            </div>
          )}
        </div>
      </Section>

      <Section icon={Smartphone} title="Apple Pay · Atajo de iPhone">
        <ApplePayShortcutConfig
          tarjetas={tarjetas}
          onSyncApplePay={onSyncApplePay}
          onNavigate={onNavigate}
        />
      </Section>

      <Section icon={Mail} title="Notificaciones por correo">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 10, lineHeight: 1.5 }}>
          Correo donde recibes el resumen diario de alertas (pagos, membresías, contratos, productos por
          agotarse). Requiere tener configurada la Cloud Function del aviso diario.
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="tu@correo.com"
            style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
          <button
            onClick={handleSaveEmail}
            disabled={savingEmail}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              padding: "8px 14px",
              fontSize: 12.5,
              fontWeight: 500,
              background: savedEmail ? "var(--sage)" : "var(--ink)",
              color: savedEmail ? "#fff" : "var(--paper)",
              border: "none",
              borderRadius: 8,
              cursor: savingEmail ? "not-allowed" : "pointer",
            }}
          >
            {savedEmail && <Check size={13} />}
            {savingEmail ? "Guardando…" : savedEmail ? "Guardado" : "Guardar"}
          </button>
        </div>
      </Section>

      <Section icon={Mail} title="Correo Automático de Presupuesto por Quincena">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12, lineHeight: 1.5 }}>
          Envío automático <strong>1 día antes de cada día de cobro</strong> configurado ({evalEnvioPrevio.diasCobro.join(", ")}) con todo lo presupuestado para esa quincena (categorías, préstamos, tarjetas, contratos y eventos), segmentado por método de pago.
        </div>

        <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
          <input
            type="email"
            value={reporteEmailInput}
            onChange={(e) => setReporteEmailInput(e.target.value)}
            placeholder="iventuramena@gmail.com"
            style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
          <button
            type="button"
            onClick={handleGuardarCorreoReportes}
            disabled={savingReporteEmail}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              padding: "8px 14px",
              fontSize: 12.5,
              fontWeight: 500,
              background: "var(--ink)",
              color: "var(--paper)",
              border: "none",
              borderRadius: 8,
              cursor: savingReporteEmail ? "not-allowed" : "pointer",
            }}
          >
            {savingReporteEmail ? "Guardando…" : "Guardar"}
          </button>
        </div>

        <div style={{ background: "var(--card-subtle, rgba(0,0,0,0.02))", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 12, display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Días de cobro activos:</span>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--sage)" }}>
              Días {evalEnvioPrevio.diasCobro.join(", ")} de cada mes
            </span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Momento de envío:</span>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--accent, #3b82f6)" }}>
              1 día antes de cada cobro (8:00 a. m. RD)
            </span>
          </div>
          {evalEnvioPrevio.proximaFechaEnvio && proximoPeriodo && (
            <div style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 8, marginTop: 4, display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}>
                <span style={{ color: "var(--ink-soft)" }}>Próximo envío programado:</span>
                <strong style={{ color: "var(--ink)" }}>
                  {formatearFechaLargaEs(evalEnvioPrevio.proximaFechaEnvio)} (cobro {formatearFechaLargaEs(evalEnvioPrevio.proximaFechaCobro)})
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}>
                <span style={{ color: "var(--ink-soft)" }}>Quincena que cubre:</span>
                <strong style={{ color: "var(--ink)" }}>
                  {formatearEtiquetaPeriodo(proximoPeriodo, evalEnvioPrevio.diasCobro)}
                </strong>
              </div>
              {previewProximoPresupuesto && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}>
                  <span style={{ color: "var(--ink-soft)" }}>Total presupuestado detectado:</span>
                  <strong style={{ color: "var(--sage)" }}>
                    ${Number(previewProximoPresupuesto.totales.total || 0).toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ({previewProximoPresupuesto.items.length} partidas)
                  </strong>
                </div>
              )}
            </div>
          )}
          {reportesEmailConfig?.ultimoEnvio && (
            <div style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 6, marginTop: 2, display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, color: "var(--ink-soft)" }}>
              <span>Último reporte enviado:</span>
              <span>{new Date(reportesEmailConfig.ultimoEnvio.timestamp || reportesEmailConfig.ultimoEnvio.fecha).toLocaleString("es-DO")}</span>
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Envío automático un día antes de cada cobro</div>
            <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
              Enviar el presupuesto completo a {(reporteEmailInput || "iventuramena@gmail.com").trim()} el día previo a cada cobro
            </div>
          </div>
          <Switch checked={reportesEmailConfig?.activoDiasCobro !== false} onChange={handleToggleReportesEmail} />
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            onClick={handleEnviarPruebaAhora}
            disabled={sendingTestReporte || sendingAutoTestReporte || !proximoPeriodo}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              fontSize: 12.5,
              fontWeight: 600,
              background: "var(--sage)",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: sendingTestReporte ? "not-allowed" : "pointer",
            }}
          >
            {sendingTestReporte ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            {sendingTestReporte ? "Enviando por Gmail…" : "Probar envío por Gmail"}
          </button>

          <button
            type="button"
            onClick={handleProbarColaAutomatica}
            disabled={sendingAutoTestReporte || sendingTestReporte || !proximoPeriodo}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              fontSize: 12.5,
              fontWeight: 600,
              background: "var(--ink)",
              color: "var(--paper)",
              border: "none",
              borderRadius: 8,
              cursor: sendingAutoTestReporte ? "not-allowed" : "pointer",
            }}
          >
            {sendingAutoTestReporte ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            {sendingAutoTestReporte ? "Probando cola…" : "Probar cola automática (Firebase)"}
          </button>

          <button
            type="button"
            onClick={() => setMostrarPreviewReporte((v) => !v)}
            disabled={!proximoPeriodo || !previewProximoPresupuesto}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 12px",
              fontSize: 12.5,
              fontWeight: 600,
              background: "transparent",
              color: "var(--ink-soft)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            {mostrarPreviewReporte ? <EyeOff size={14} /> : <Eye size={14} />}
            {mostrarPreviewReporte ? "Ocultar vista previa" : "Ver vista previa"}
          </button>
        </div>

        {mostrarPreviewReporte && previewHtmlReporte && (
          <div
            style={{
              marginTop: 12,
              border: "1px solid var(--line)",
              borderRadius: 10,
              overflow: "hidden",
              height: 360,
              background: "#0b0f19",
            }}
          >
            <iframe
              title="Vista previa presupuesto quincenal"
              srcDoc={previewHtmlReporte}
              sandbox=""
              style={{ width: "100%", height: "100%", border: "none" }}
            />
          </div>
        )}

        {testReporteFeedback && (
          <div
            style={{
              marginTop: 10,
              padding: "8px 10px",
              borderRadius: 8,
              fontSize: 12,
              background: testReporteFeedback.tipo === "ok" ? "rgba(16, 185, 129, 0.12)" : "rgba(239, 68, 68, 0.12)",
              color: testReporteFeedback.tipo === "ok" ? "var(--sage)" : "var(--stamp)",
              border: `1px solid ${testReporteFeedback.tipo === "ok" ? "var(--sage)" : "var(--stamp)"}`,
            }}
          >
            {testReporteFeedback.texto}
          </div>
        )}
      </Section>

      <Section icon={WhatsAppIcon} title="Notificaciones de Pago por WhatsApp">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12, lineHeight: 1.5 }}>
          Al marcar el pago de una cuota de préstamo en el <strong>Checklist</strong> (por ejemplo PT01 para Ochoa Finauto),
          se genera y abre automáticamente una notificación de WhatsApp con el comprobante detallado para enviarlo al número configurado de la entidad.
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Notificar pagos vía WhatsApp</div>
            <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
              {whatsappConfig?.activo !== false ? "Activado — se notificará por WhatsApp al marcar en el Checklist" : "Desactivado"}
            </div>
          </div>
          <Switch checked={whatsappConfig?.activo !== false} onChange={handleToggleWhatsapp} disabled={savingWhatsapp} />
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, padding: "8px 10px", background: "var(--card-subtle, rgba(0,0,0,0.02))", border: "1px solid var(--line)", borderRadius: 8, marginBottom: 12 }}>
          <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>
            💡 También puedes activar o desactivar la notificación individualmente en cada entidad desde el módulo <strong>Entidades</strong>.
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate("entidades")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "4px 10px",
                fontSize: 11.5,
                fontWeight: 600,
                background: "var(--sage-bg)",
                color: "var(--sage)",
                border: "1px solid var(--sage)",
                borderRadius: 6,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              Ir a Entidades →
            </button>
          )}
        </div>

        {whatsappConfig?.activo !== false && (
          <div style={{ marginTop: 14, borderTop: "1px solid var(--line-soft)", paddingTop: 14 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
              <Landmark size={14} style={{ color: "var(--amber)" }} />
              <span>Número de WhatsApp asignado a cada entidad de préstamo:</span>
            </div>

            {entidades.length === 0 ? (
              <div style={{ fontSize: 12, color: "var(--ink-soft)", fontStyle: "italic" }}>
                Aún no tienes entidades registradas. Ve a la sección Entidades para agregarlas.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {entidades
                  .filter((e) => {
                    const tienePrestamo = (prestamos || []).some(
                      (p) => p.entidadId === e.docId || (p.entidadName && p.entidadName.toLowerCase() === e.name.toLowerCase())
                    );
                    return tienePrestamo || entidades.length <= 8;
                  })
                  .map((e) => {
                    const prestamosAsociados = (prestamos || []).filter(
                      (p) => p.entidadId === e.docId || (p.entidadName && p.entidadName.toLowerCase() === e.name.toLowerCase())
                    );
                    const telActual = telefonosEntidad[e.docId] !== undefined ? telefonosEntidad[e.docId] : (e.phone || "");
                    const guardando = guardandoTelId === e.docId;
                    const guardado = guardadoTelId === e.docId;

                    return (
                      <div
                        key={e.docId}
                        style={{
                          background: "var(--card-subtle, rgba(0,0,0,0.02))",
                          border: "1px solid var(--line)",
                          borderRadius: 9,
                          padding: "10px 12px",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 6 }}>
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>{e.name}</div>
                            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                              {prestamosAsociados.length > 0 ? (
                                <span style={{ color: "var(--amber)", fontWeight: 500 }}>
                                  Asociada a {prestamosAsociados.map((p) => `Préstamo ${p.numero || ""}`).join(", ")}
                                </span>
                              ) : (
                                <span>{e.type || "Entidad financiera"}</span>
                              )}
                            </div>
                          </div>
                          {e.phone ? (
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 600,
                                padding: "2px 7px",
                                borderRadius: 10,
                                background: "rgba(16, 185, 129, 0.15)",
                                color: "#10b981",
                                border: "1px solid rgba(16, 185, 129, 0.35)",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <WhatsAppIcon size={11} color="#10b981" /> Listo
                            </span>
                          ) : (
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 600,
                                padding: "2px 7px",
                                borderRadius: 10,
                                background: "var(--stamp-bg)",
                                color: "var(--stamp)",
                              }}
                            >
                              Sin número
                            </span>
                          )}
                        </div>

                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <div style={{ position: "relative", flex: 1 }}>
                            <input
                              type="tel"
                              placeholder="Ej. 809-555-1234"
                              value={telActual}
                              onChange={(ev) =>
                                setTelefonosEntidad((prev) => ({ ...prev, [e.docId]: ev.target.value }))
                              }
                              style={{
                                width: "100%",
                                padding: "6px 8px 6px 26px",
                                border: "1px solid var(--line)",
                                borderRadius: 7,
                                fontSize: 12.5,
                                background: "var(--card)",
                              }}
                            />
                            <Phone
                              size={12}
                              style={{
                                position: "absolute",
                                left: 8,
                                top: "50%",
                                transform: "translateY(-50%)",
                                color: "var(--ink-soft)",
                              }}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleGuardarTelefonoEntidad(e)}
                            disabled={guardando}
                            style={{
                              padding: "6px 12px",
                              fontSize: 12,
                              fontWeight: 600,
                              background: guardado ? "var(--sage)" : "var(--ink)",
                              color: guardado ? "#fff" : "var(--paper)",
                              border: "none",
                              borderRadius: 7,
                              cursor: guardando ? "wait" : "pointer",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {guardando ? "…" : guardado ? "✓ Guardado" : "Guardar"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}

            <div
              style={{
                marginTop: 12,
                padding: "8px 10px",
                borderRadius: 8,
                background: "rgba(37, 211, 102, 0.08)",
                border: "1px solid rgba(37, 211, 102, 0.25)",
                fontSize: 11.5,
                color: "var(--ink)",
                lineHeight: 1.45,
              }}
            >
              <div style={{ fontWeight: 600, color: "#10b981", marginBottom: 2, display: "flex", alignItems: "center", gap: 4 }}>
                <WhatsAppIcon size={12} color="#10b981" /> Mensaje automático generado:
              </div>
              <div style={{ fontStyle: "italic", color: "var(--ink-soft)" }}>
                "Hola *[Entidad]*, le notificamos que se ha registrado el pago de la cuota del préstamo *[PT01]* por un monto de *RD$ [Monto]* en fecha [Día/Mes/Año]. ¡Muchas gracias!"
              </div>
            </div>
          </div>
        )}
      </Section>

      <Section icon={LineChart} title="Precios de acciones">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 10, lineHeight: 1.5 }}>
          Clave de API de{" "}
          <a href="https://finnhub.io/register" target="_blank" rel="noreferrer" style={{ color: "var(--sage)" }}>
            finnhub.io
          </a>{" "}
          (plan gratis) usada para mostrar precios en Inicio → Acciones.
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <input
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder="Tu API key de Finnhub"
            style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
          <button
            onClick={handleSaveApiKey}
            disabled={savingKey}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              padding: "8px 14px",
              fontSize: 12.5,
              fontWeight: 500,
              background: savedKey ? "var(--sage)" : "var(--ink)",
              color: savedKey ? "#fff" : "var(--paper)",
              border: "none",
              borderRadius: 8,
              cursor: savingKey ? "not-allowed" : "pointer",
            }}
          >
            {savedKey && <Check size={13} />}
            {savingKey ? "Guardando…" : savedKey ? "Guardado" : "Guardar"}
          </button>
        </div>
      </Section>

      <Section icon={HandCoins} title="Diezmo automático">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12, lineHeight: 1.5 }}>
          Si lo activas, se calcula un porcentaje de tu ingreso mensual neto y se suma automáticamente a Presupuesto
          mensual, repartido entre las dos quincenas.
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: diezmoConfig?.activo ? 12 : 0 }}>
          <span style={{ fontSize: 13 }}>Activar diezmo automático</span>
          <Switch checked={!!diezmoConfig?.activo} onChange={handleToggleDiezmo} disabled={savingDiezmo} />
        </div>
        {diezmoConfig?.activo && (
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input
              className="despensa-mono"
              type="number"
              min="0"
              max="100"
              step="0.5"
              value={diezmoPorcentaje}
              onChange={(e) => setDiezmoPorcentaje(e.target.value)}
              onBlur={handleSaveDiezmoPorcentaje}
              style={{ width: 80, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>% del ingreso mensual</span>
          </div>
        )}
      </Section>

      <Section icon={Mail} title="Registro automático desde correo (Banco Popular)">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12, lineHeight: 1.5 }}>
          Cuando llega un correo de notificaciones@popularenlinea.com aprobando un consumo, se registra
          automáticamente como gasto — controlado por un Google Apps Script en tu Gmail, que corre cada 15
          minutos. Este interruptor no activa el script en sí (eso se configura una sola vez en Google), pero
          controla si debe registrar algo o ignorarlo.
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
          <span style={{ fontSize: 13 }}>Activar registro automático</span>
          <Switch checked={integracionCorreoConfig?.activo !== false} onChange={handleToggleIntegracionCorreo} disabled={savingIntegracionCorreo} />
        </div>

        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 6 }}>
            Tarjetas habilitadas (últimos 4 dígitos, separados por coma — vacío = todas)
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              value={tarjetasHabilitadasInput}
              onChange={(e) => setTarjetasHabilitadasInput(e.target.value)}
              placeholder="ej. 6011, 5513"
              style={{ flex: 1, padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <button
              onClick={handleGuardarTarjetasHabilitadas}
              disabled={savingIntegracionCorreo}
              style={{ padding: "7px 12px", fontSize: 12, fontWeight: 600, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer" }}
            >
              Guardar
            </button>
          </div>
        </div>

        {integracionCorreoEstado && (
          <div style={{ background: "var(--paper)", borderRadius: 8, padding: "10px 12px", fontSize: 12 }}>
            <div style={{ color: "var(--ink-soft)", marginBottom: 4 }}>
              Última sincronización:{" "}
              {integracionCorreoEstado.ultimaEjecucion?.toDate
                ? integracionCorreoEstado.ultimaEjecucion.toDate().toLocaleString("es")
                : "—"}
            </div>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
              <span>
                Registrados: <strong className="despensa-mono">{integracionCorreoEstado.correosRegistrados || 0}</strong>
              </span>
              <span>
                Errores: <strong className="despensa-mono" style={{ color: integracionCorreoEstado.errores ? "var(--stamp)" : "inherit" }}>{integracionCorreoEstado.errores || 0}</strong>
              </span>
            </div>
            {integracionCorreoEstado.ultimoResultado && (
              <div style={{ color: "var(--ink-soft)", marginTop: 4 }}>Último resultado: {integracionCorreoEstado.ultimoResultado}</div>
            )}
          </div>
        )}
      </Section>

      {isOwner && (
        <Section icon={Bot} title="Conector MCP en vivo para Claude (solo lectura)">
          <ConfiguracionClaudeMcpCard isOwner={isOwner} />
        </Section>
      )}

      <Section icon={PiggyBank} title="Modo Ahorro">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12, lineHeight: 1.5 }}>
          Reserva un porcentaje de tu ingreso mensual neto como ahorro, sumado automáticamente a Presupuesto
          mensual, repartido entre las dos quincenas.
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: ahorroConfig?.activo ? 10 : 0 }}>
          <span style={{ fontSize: 13 }}>Activar Modo Ahorro</span>
          <Switch checked={!!ahorroConfig?.activo} onChange={handleToggleAhorro} disabled={savingAhorro} />
        </div>
        {ahorroConfig?.activo && (
          <>
            <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 12 }}>
              <input
                className="despensa-mono"
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={ahorroPorcentaje}
                onChange={(e) => setAhorroPorcentaje(e.target.value)}
                onBlur={handleSaveAhorroPorcentaje}
                style={{ width: 80, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
              <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>% del ingreso mensual</span>
            </div>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
              <span style={{ fontSize: 12.5, color: "var(--ink-soft)", lineHeight: 1.5 }}>
                Priorizar gastos fijos y deudas primero: si tu nivel de endeudamiento está "Alto" o "Crítico"
                (más de 35% de tu ingreso comprometido), no aplicar el ahorro esa quincena.
              </span>
              <Switch checked={ahorroConfig?.condicionadoADeuda !== false} onChange={handleToggleCondicionado} disabled={savingAhorro} />
            </div>
          </>
        )}

        {/* Regla de ahorro obligatorio mínimo y prioridad de deudas */}
        <div
          style={{
            marginTop: 14,
            paddingTop: 14,
            borderTop: "1px solid var(--line)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
              <ShieldCheck size={15} style={{ color: ahorroConfig?.obligatorio ? "var(--sage)" : "var(--ink-soft)" }} />
              Ahorro obligatorio mínimo
            </div>
            {(() => {
              const umbral = Number(ahorroConfig?.umbralEndeudamientoMax ?? UMBRAL_ENDEUDAMIENTO_DEFAULT);
              const pct = endeudamientoActual.nivelEndeudamiento;
              const alto = pct > umbral;
              return (
                <span
                  className="despensa-mono"
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 6,
                    background: alto ? "var(--stamp-bg, rgba(239,68,68,0.12))" : "var(--sage-bg)",
                    color: alto ? "var(--stamp)" : "var(--sage)",
                    border: `1px solid ${alto ? "var(--stamp)" : "var(--sage)"}`,
                  }}
                >
                  Endeudamiento: {pct.toFixed(1)}% {alto ? `(>${umbral}%)` : `(≤${umbral}%)`}
                </span>
              );
            })()}
          </div>

          <div style={{ fontSize: 12, color: "var(--ink-soft)", lineHeight: 1.45 }}>
            Si está activo y tu endeudamiento es igual o menor al límite configurado, <strong>el Checklist bloqueará todos los gastos</strong> hasta registrar el ahorro mínimo de la quincena. Si supera el límite, el ahorro obligatorio se pausa y se <strong>prioriza el pago de deudas</strong>.
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
              {ahorroConfig?.obligatorio ? <Lock size={13} style={{ color: "var(--sage)" }} /> : null}
              Activar ahorro obligatorio
            </span>
            <Switch
              checked={!!ahorroConfig?.obligatorio}
              onChange={handleToggleAhorroObligatorio}
              disabled={savingAhorro}
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 10 }}>
            <div>
              <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>
                Mínimo por quincena (RD$)
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="despensa-mono"
                  type="number"
                  min="0"
                  step="100"
                  value={ahorroMontoMinimo}
                  onChange={(e) => setAhorroMontoMinimo(e.target.value)}
                  style={{ flex: 1, minWidth: 0, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--paper)", color: "var(--ink)" }}
                />
                <button
                  type="button"
                  disabled={savingAhorro}
                  onClick={handleGuardarMontoMinimo}
                  style={{ padding: "7px 11px", fontSize: 12, fontWeight: 600, borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", cursor: "pointer" }}
                >
                  Guardar
                </button>
              </div>
            </div>
            <div>
              <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>
                Límite endeudamiento (%)
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="despensa-mono"
                  type="number"
                  min="5"
                  max="90"
                  step="1"
                  value={ahorroUmbralDeuda}
                  onChange={(e) => setAhorroUmbralDeuda(e.target.value)}
                  style={{ flex: 1, minWidth: 0, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--paper)", color: "var(--ink)" }}
                />
                <button
                  type="button"
                  disabled={savingAhorro}
                  onClick={handleGuardarUmbralDeuda}
                  style={{ padding: "7px 11px", fontSize: 12, fontWeight: 600, borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", cursor: "pointer" }}
                >
                  Guardar
                </button>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
            <span style={{ fontSize: 12, color: "var(--ink-soft)", lineHeight: 1.45 }}>
              Priorizar el pago de deudas (préstamos y tarjetas) antes que otros gastos cuando tu endeudamiento supere el límite.
            </span>
            <Switch
              checked={ahorroConfig?.priorizarDeudasSobreUmbral !== false}
              onChange={handleTogglePriorizarDeudas}
              disabled={savingAhorro}
            />
          </div>

          <div style={{ fontSize: 11, color: "var(--ink-soft)", background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: "8px 10px", lineHeight: 1.45 }}>
            <Lock size={11} style={{ display: "inline", marginRight: 5, verticalAlign: "-1px" }} />
            Para <strong>desactivar</strong> el ahorro obligatorio (o bajar el monto mínimo) te enviaremos un <strong>código de 6 dígitos a tu correo</strong> ({user?.email || "tu cuenta"}). El envío directo por SMS requiere un servicio externo de telefonía (ej. Twilio).
          </div>

          {ahorroAviso && (
            <div style={{ fontSize: 12, color: "var(--sage)", background: "var(--sage-bg)", border: "1px solid var(--sage)", borderRadius: 8, padding: "7px 10px", fontWeight: 600 }}>
              {ahorroAviso}
            </div>
          )}
        </div>
      </Section>

      <Section icon={Trophy} title="Categorías que generan puntos">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12, lineHeight: 1.5 }}>
          Elige exactamente qué categorías de gasto otorgan puntos al pagarlas (además de los préstamos y aportes a
          metas de ahorro, que siempre generan puntos). Estas categorías no podrán recibir puntos por canje.
        </div>
        {(categoriasGasto || []).length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>
            Todavía no tienes categorías de gasto creadas. Ve a Presupuesto → Categoría de gasto para crear una.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {categoriasGasto.map((c) => {
              const noEsencial = esCategoriaNoEsencial(c, c.nombre);
              const activo = categoriasPuntos.includes(c.nombre);
              return (
                <label
                  key={c.id}
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "7px 2px", cursor: noEsencial && !activo ? "not-allowed" : "pointer", opacity: noEsencial && !activo ? 0.6 : 1 }}
                >
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    <span style={{ fontSize: 13 }}>{c.nombre}</span>
                    {noEsencial && (
                      <span style={{ fontSize: 10.5, color: "var(--stamp)" }}>
                        No esencial (solo consume puntos, no los genera)
                      </span>
                    )}
                  </div>
                  <Switch
                    checked={activo}
                    onChange={() => toggleCategoriaPuntos(c.nombre)}
                    disabled={savingCategoriasPuntos || (noEsencial && !activo)}
                  />
                </label>
              );
            })}
          </div>
        )}
      </Section>

      <Section icon={Gauge} title="Tope de ajuste automático de presupuesto">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12, lineHeight: 1.5 }}>
          Si tienes un gasto variable que fluctúa (como combustible o supermercado), la app puede ajustar automáticamente el
          presupuesto de la <strong>próxima</strong> quincena para reflejar lo que realmente gastas, sin pasar del tope que definas aquí.
          Los <strong>gastos fijos</strong> (como alquiler, estacionamiento o cuotas) no tienen tope porque son obligaciones acordadas de monto fijo; pagar lo pactado es cumplir el compromiso.
        </div>
        {(categoriasGasto || []).length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>
            Todavía no tienes categorías de gasto creadas. Ve a Presupuesto → Categoría de gasto para crear una.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {categoriasGasto.map((c) => {
              const esFijo =
                c.clasificacion === "Fijo" ||
                c.tipoGastoChecklist === "pago_unico" ||
                GASTO_CATS_FIJO.includes(c.nombre) ||
                /^(estacionamiento|parqueo|alquiler|renta|mantenimiento|colegiatura|universidad|colegio|gym|gimnasio|internet|telefono|celular|seguro|cuota|vivienda|servicios)/i.test(c.nombre);

              return (
                <div key={c.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: esFijo ? 600 : 400 }}>{c.nombre}</span>
                    {esFijo && (
                      <span style={{ fontSize: 10.5, padding: "2px 7px", borderRadius: 4, background: "var(--stamp-bg)", color: "var(--stamp)", fontWeight: 600 }}>
                        Gasto fijo (no aplica tope)
                      </span>
                    )}
                  </div>
                  {esFijo ? (
                    <span style={{ fontSize: 11.5, color: "var(--ink-soft)", fontStyle: "italic" }}>
                      Monto fijo pactado
                    </span>
                  ) : (
                    <input
                      className="despensa-mono"
                      type="number"
                      min="0"
                      step="1"
                      placeholder="Sin tope"
                      defaultValue={topesAjuste[c.nombre] || ""}
                      onBlur={(e) => saveTopeAjuste(c.nombre, e.target.value)}
                      style={{ width: 100, padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5, textAlign: "right" }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section icon={CreditCard} title="Control de liquidez para tarjetas entre quincenas">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12, lineHeight: 1.5 }}>
          Protege el efectivo y transferencias de la quincena en que vencerá tu tarjeta. Cada consumo con tarjeta de crédito
          se proyecta a su fecha real de pago para que, al cobrar y saldarla, no te quedes sin dinero disponible.
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
              Activar control de liquidez
            </div>
            <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
              Muestra tu techo seguro en Tarjetas, registro de gastos y notificaciones
            </div>
          </div>
          <Switch
            checked={liquidezDraft.activo}
            onChange={() => {
              const nextActivo = !liquidezDraft.activo;
              setLiquidezDraft((prev) => ({ ...prev, activo: nextActivo }));
              handleGuardarLiquidezTarjeta({ activo: nextActivo });
            }}
          />
        </div>

        {liquidezDraft.activo && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink)", marginBottom: 6 }}>
                Cómo calcular el dinero a reservar en la quincena de pago
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
                {[
                  {
                    id: "presupuesto_efectivo",
                    titulo: "Presupuesto efectivo",
                    desc: "Suma lo presupuestado en efectivo, transferencia y débito (Recomendado)",
                  },
                  {
                    id: "monto_fijo",
                    titulo: "Monto fijo (RD$)",
                    desc: "Reserva una cantidad fija en efectivo cada quincena",
                  },
                  {
                    id: "porcentaje",
                    titulo: "Porcentaje (%)",
                    desc: "Protege un % de tu ingreso neto quincenal",
                  },
                ].map((op) => {
                  const sel = liquidezDraft.modoReserva === op.id;
                  return (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => setLiquidezDraft((prev) => ({ ...prev, modoReserva: op.id }))}
                      style={{
                        textAlign: "left",
                        padding: "9px 10px",
                        borderRadius: 9,
                        border: `1.5px solid ${sel ? "var(--sage)" : "var(--line)"}`,
                        background: sel ? "var(--sage-bg)" : "var(--paper)",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, color: sel ? "var(--sage)" : "var(--ink)" }}>
                        {op.titulo}
                      </div>
                      <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 3, lineHeight: 1.35 }}>
                        {op.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {liquidezDraft.modoReserva === "presupuesto_efectivo" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "10px 12px", borderRadius: 9, background: "var(--paper)", border: "1px solid var(--line-soft)" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)" }}>
                      Incluir partidas sin método definido
                    </div>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                      Por seguridad, las trata como efectivo/transferencia hasta que les asignes método
                    </div>
                  </div>
                  <Switch
                    checked={liquidezDraft.incluirSinMetodoEnReserva}
                    onChange={() =>
                      setLiquidezDraft((prev) => ({
                        ...prev,
                        incluirSinMetodoEnReserva: !prev.incluirSinMetodoEnReserva,
                      }))
                    }
                  />
                </div>

                <div>
                  <label style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "block", marginBottom: 4 }}>
                    Colchón extra para imprevistos en efectivo (RD$, opcional)
                  </label>
                  <input
                    className="despensa-mono"
                    type="number"
                    min="0"
                    step="100"
                    value={liquidezDraft.margenExtraEfectivo}
                    onChange={(e) =>
                      setLiquidezDraft((prev) => ({
                        ...prev,
                        margenExtraEfectivo: e.target.value === "" ? "" : Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    placeholder="0"
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  />
                </div>
              </div>
            )}

            {liquidezDraft.modoReserva === "monto_fijo" && (
              <div style={{ padding: "10px 12px", borderRadius: 9, background: "var(--paper)", border: "1px solid var(--line-soft)" }}>
                <label style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "block", marginBottom: 4 }}>
                  Efectivo mínimo a proteger por quincena (RD$)
                </label>
                <input
                  className="despensa-mono"
                  type="number"
                  min="0"
                  step="500"
                  value={liquidezDraft.montoFijoReserva}
                  onChange={(e) =>
                    setLiquidezDraft((prev) => ({
                      ...prev,
                      montoFijoReserva: e.target.value === "" ? "" : Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  placeholder="10000"
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                />
              </div>
            )}

            {liquidezDraft.modoReserva === "porcentaje" && (
              <div style={{ padding: "10px 12px", borderRadius: 9, background: "var(--paper)", border: "1px solid var(--line-soft)" }}>
                <label style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "block", marginBottom: 4 }}>
                  Porcentaje del ingreso neto quincenal a proteger (%)
                </label>
                <input
                  className="despensa-mono"
                  type="number"
                  min="0"
                  max="95"
                  step="1"
                  value={liquidezDraft.porcentajeReserva}
                  onChange={(e) =>
                    setLiquidezDraft((prev) => ({
                      ...prev,
                      porcentajeReserva: e.target.value === "" ? "" : Math.min(95, Math.max(0, Number(e.target.value) || 0)),
                    }))
                  }
                  placeholder="30"
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                />
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, alignItems: "center" }}>
              <div>
                <label style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "block", marginBottom: 4 }}>
                  Alertar al superar (% del techo)
                </label>
                <input
                  className="despensa-mono"
                  type="number"
                  min="40"
                  max="100"
                  step="5"
                  value={liquidezDraft.umbralAlertaPct}
                  onChange={(e) =>
                    setLiquidezDraft((prev) => ({
                      ...prev,
                      umbralAlertaPct: e.target.value === "" ? "" : Math.min(100, Math.max(40, Number(e.target.value) || 80)),
                    }))
                  }
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: 14 }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)" }}>Bloquear exceso</div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                    {liquidezDraft.bloquearExcesoGasto ? "Impide guardar el gasto" : "Solo advertencia visual"}
                  </div>
                </div>
                <Switch
                  checked={liquidezDraft.bloquearExcesoGasto}
                  onChange={() =>
                    setLiquidezDraft((prev) => ({ ...prev, bloquearExcesoGasto: !prev.bloquearExcesoGasto }))
                  }
                />
              </div>
            </div>

            {previewLiquidezTarjetas.length > 0 && (
              <div style={{ padding: "10px 12px", borderRadius: 9, background: "var(--paper)", border: "1px solid var(--line)" }}>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.03em", color: "var(--ink-soft)", marginBottom: 8 }}>
                  Vista previa con tus ciclos actuales
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {previewLiquidezTarjetas.slice(0, 2).map((ciclo) => {
                    const colorEstado =
                      ciclo.nivel === "critico"
                        ? "var(--stamp)"
                        : ciclo.nivel === "alerta"
                          ? "var(--amber)"
                          : "var(--sage)";
                    const pctBarra = Math.min(100, Math.max(0, ciclo.porcentajeUso));
                    return (
                      <div key={ciclo.periodoKey} style={{ fontSize: 11.5 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 4 }}>
                          <span style={{ fontWeight: 600, color: "var(--ink)" }}>
                            Pago {ciclo.fechaPagoCorta || ciclo.fechaPagoStr} · {ciclo.periodoLabel}
                          </span>
                          <span className="despensa-mono" style={{ fontWeight: 700, color: colorEstado }}>
                            {ciclo.sinDatosIngreso
                              ? "Sin ingreso configurado"
                              : `Techo RD$ ${Math.round(ciclo.techoSeguroTarjetas).toLocaleString("es")}`}
                          </span>
                        </div>
                        {!ciclo.sinDatosIngreso && (
                          <>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 10px", fontSize: 11, color: "var(--ink-soft)", marginBottom: 5 }}>
                              <span>
                                Ingreso: <strong className="despensa-mono">RD$ {Math.round(ciclo.ingresoQuincena).toLocaleString("es")}</strong>
                              </span>
                              <span>
                                Reservado: <strong className="despensa-mono">RD$ {Math.round(ciclo.reservaEfectivo).toLocaleString("es")}</strong>
                              </span>
                              <span>
                                Acumulado TC: <strong className="despensa-mono" style={{ color: colorEstado }}>RD$ {Math.round(ciclo.consumidoTarjetasQuincena).toLocaleString("es")}</strong>
                              </span>
                            </div>
                            <div style={{ height: 6, borderRadius: 99, background: "var(--line-soft)", overflow: "hidden" }}>
                              <div style={{ width: `${pctBarra}%`, height: "100%", background: colorEstado, borderRadius: 99, transition: "width 0.2s ease" }} />
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div style={{ fontSize: 11, color: liquidezError ? "var(--stamp)" : "var(--ink-soft)" }}>
                {liquidezError
                  ? liquidezError
                  : liquidezConfig.modoReserva === "presupuesto_efectivo"
                    ? "Sincronizado con tu Presupuesto y Checklist quincenal."
                    : "Guardado en tu cuenta para todos tus dispositivos."}
              </div>
              <button
                type="button"
                onClick={() => handleGuardarLiquidezTarjeta()}
                disabled={savingLiquidez}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 14px",
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: "var(--sage)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  cursor: savingLiquidez ? "not-allowed" : "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                <Check size={13} />
                {savingLiquidez ? "Guardando…" : savedLiquidez ? "Guardado" : "Guardar control"}
              </button>
            </div>
          </div>
        )}
      </Section>

      <Section icon={Gauge} title="Días de cobro">
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12, lineHeight: 1.5 }}>
          Los días en que recibes tu ingreso definen cómo se dividen tus quincenas. Por ejemplo, con 15 y 30: los días
          1-14 son la quincena que empezó con el cobro del 30 del mes anterior, y los días 15-29 son la quincena
          financiada por el cobro del 15 — el día 30/31 ya pertenece a la siguiente quincena, no a la de ese mes.
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input
            className="despensa-mono"
            placeholder="Ej. 15, 30"
            value={diasCobroInput}
            onChange={(e) => setDiasCobroInput(e.target.value)}
            style={{ flex: 1, minWidth: 140, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
          <button
            onClick={handleGuardarDiasCobro}
            disabled={savingDiasCobro}
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", fontSize: 13, fontWeight: 600, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: savingDiasCobro ? "not-allowed" : "pointer" }}
          >
            <Check size={13} /> {savingDiasCobro ? "Guardando…" : "Guardar"}
          </button>
        </div>
        {diasCobroError && <div style={{ marginTop: 8, fontSize: 12, color: "var(--stamp)" }}>{diasCobroError}</div>}
        <div style={{ marginTop: 10, fontSize: 11, color: "var(--sage)" }}>
          Activo en toda la app: define las quincenas en Presupuesto, Checklist de pagos y el envío automático de correos 1 día antes de cada cobro.
        </div>
      </Section>

      <Section icon={AlertTriangle} title="Zona de Peligro" danger>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <p style={{ margin: 0, fontSize: 13, color: "var(--ink-soft)", lineHeight: 1.5 }}>
            {isOwner
              ? "Esta es la cuenta del Administrador / Propietario principal del sistema. Está protegida contra eliminación para garantizar la continuidad del servicio."
              : "Al eliminar tu cuenta se borrarán permanentemente todos tus datos personales, movimientos, cuentas, presupuestos, tarjetas, metas y configuraciones. Esta acción es definitiva e irreversible."}
          </p>

          {isOwner ? (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 12px",
                background: "var(--amber-bg)",
                border: "1px solid var(--amber)",
                borderRadius: 8,
                fontSize: 12.5,
                color: "var(--amber)",
                fontWeight: 600,
                alignSelf: "flex-start",
              }}
            >
              <Lock size={15} />
              Cuenta de Administrador Principal protegida
            </div>
          ) : (
            <button
              onClick={() => {
                setDeleteConfirmInput("");
                setDeleteError(null);
                setShowDeleteModal(true);
              }}
              style={{
                alignSelf: "flex-start",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "9px 16px",
                background: "rgba(239, 68, 68, 0.08)",
                color: "var(--stamp)",
                border: "1px solid var(--stamp)",
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              <Trash2 size={15} />
              Eliminar mi cuenta definitivamente
            </button>
          )}
        </div>
      </Section>

      <ModalPlanesSuscripcion
        isOpen={showPlanesModal}
        onClose={() => setShowPlanesModal(false)}
        user={user}
        isOwner={isOwner}
        planActual={planActual}
        usuariosRegistrados={usuariosRegistrados}
      />

      {showDeleteModal && (
        <div
          onClick={() => !deletingAccount && setShowDeleteModal(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.65)",
            backdropFilter: "blur(4px)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(460px, 94vw)",
              background: "var(--card)",
              border: "1px solid var(--line)",
              borderRadius: 16,
              padding: "24px 22px",
              display: "flex",
              flexDirection: "column",
              gap: 16,
              boxShadow: "0 20px 40px rgba(0,0,0,0.35)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: "50%",
                  background: "rgba(239, 68, 68, 0.12)",
                  border: "1px solid var(--stamp)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--stamp)",
                  flexShrink: 0,
                }}
              >
                <AlertTriangle size={22} />
              </div>
              <div>
                <h3 className="despensa-tab-font" style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "var(--stamp)" }}>
                  ¿Eliminar cuenta definitivamente?
                </h3>
                <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                  Esta acción es permanente e irreversible
                </span>
              </div>
            </div>

            <div
              style={{
                fontSize: 13,
                color: "var(--ink)",
                lineHeight: 1.5,
                background: "var(--paper)",
                padding: "12px 14px",
                borderRadius: 10,
                border: "1px solid var(--line-soft)",
              }}
            >
              Se eliminarán para siempre:
              <ul style={{ margin: "6px 0 0", paddingLeft: 18, color: "var(--ink-soft)", fontSize: 12 }}>
                <li>Todos tus movimientos, transacciones e ingresos.</li>
                <li>Tus presupuestos, cuentas bancarias, tarjetas y préstamos.</li>
                <li>Metas de ahorro, activos, contratos y hábitos.</li>
                <li>Tu perfil de usuario en la base de datos y autenticación.</li>
              </ul>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 12.5, fontWeight: 600, color: "var(--ink)", marginBottom: 6 }}>
                Para confirmar, escribe <strong style={{ color: "var(--stamp)" }}>ELIMINAR</strong> a continuación:
              </label>
              <input
                type="text"
                value={deleteConfirmInput}
                onChange={(e) => setDeleteConfirmInput(e.target.value)}
                placeholder="ELIMINAR"
                disabled={deletingAccount}
                style={{
                  width: "100%",
                  padding: "9px 12px",
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  fontSize: 13,
                  color: "var(--ink)",
                  boxSizing: "border-box",
                }}
              />
            </div>

            {deleteError && (
              <div
                style={{
                  padding: "9px 12px",
                  borderRadius: 8,
                  background: "rgba(239, 68, 68, 0.1)",
                  color: "var(--stamp)",
                  fontSize: 12,
                  lineHeight: 1.4,
                }}
              >
                {deleteError}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                disabled={deletingAccount}
                style={{
                  padding: "9px 16px",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: deletingAccount ? "not-allowed" : "pointer",
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (deleteConfirmInput.trim() !== "ELIMINAR" || deletingAccount) return;
                  setDeletingAccount(true);
                  setDeleteError(null);
                  try {
                    await eliminarCuentaUsuario(user);
                    setShowDeleteModal(false);
                    window.location.reload();
                  } catch (err) {
                    console.error("Error al eliminar la cuenta:", err);
                    setDeleteError(err.message || "Error al eliminar la cuenta. Por favor intenta de nuevo.");
                    setDeletingAccount(false);
                  }
                }}
                disabled={deleteConfirmInput.trim() !== "ELIMINAR" || deletingAccount}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "9px 18px",
                  background:
                    deleteConfirmInput.trim() === "ELIMINAR" && !deletingAccount
                      ? "var(--stamp)"
                      : "var(--line)",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 700,
                  cursor:
                    deleteConfirmInput.trim() === "ELIMINAR" && !deletingAccount
                      ? "pointer"
                      : "not-allowed",
                }}
              >
                {deletingAccount ? "Eliminando cuenta…" : "Eliminar definitivamente"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de código de verificación para desactivar/reducir ahorro obligatorio */}
      {otpModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.55)",
            zIndex: 1300,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
          onClick={() => !otpVerificando && !otpEnviando && setOtpModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 420,
              background: "var(--card)",
              border: "1px solid var(--line)",
              borderRadius: 14,
              padding: 20,
              color: "var(--ink)",
              boxShadow: "0 20px 45px rgba(0,0,0,0.3)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <Lock size={18} style={{ color: "var(--sage)" }} />
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Código de verificación</h3>
            </div>
            <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "var(--ink-soft)", lineHeight: 1.5 }}>
              Para <strong>{otpModal.accionLabel}</strong>, confirma tu identidad con el código de 6 dígitos enviado a{" "}
              <strong>{user?.email || "tu correo"}</strong>.
            </p>

            <button
              type="button"
              disabled={otpEnviando}
              onClick={handleEnviarCodigoOtp}
              style={{
                width: "100%",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 7,
                padding: "9px 14px",
                marginBottom: 12,
                fontSize: 12.5,
                fontWeight: 700,
                borderRadius: 8,
                border: "1px solid var(--sage)",
                background: "var(--sage-bg)",
                color: "var(--sage)",
                cursor: otpEnviando ? "wait" : "pointer",
              }}
            >
              {otpEnviando ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
              {otpEnviado ? "Reenviar código a mi correo" : "Enviar código a mi correo"}
            </button>

            {otpInfo && (
              <div style={{ marginBottom: 10, fontSize: 12, color: "var(--sage)", background: "var(--sage-bg)", border: "1px solid var(--sage)", borderRadius: 8, padding: "8px 10px" }}>
                {otpInfo}
              </div>
            )}

            <form onSubmit={handleVerificarCodigoOtp} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div>
                <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>
                  Código de 6 dígitos
                </label>
                <input
                  className="despensa-mono"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="000000"
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    fontSize: 20,
                    fontWeight: 700,
                    letterSpacing: "0.35em",
                    textAlign: "center",
                    borderRadius: 8,
                    border: "1px solid var(--line)",
                    background: "var(--paper)",
                    color: "var(--ink)",
                  }}
                />
              </div>

              {otpError && (
                <div style={{ fontSize: 12, color: "var(--stamp)", background: "var(--stamp-bg, rgba(239,68,68,0.1))", borderRadius: 8, padding: "8px 10px" }}>
                  {otpError}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  onClick={() => setOtpModal(null)}
                  style={{ padding: "8px 14px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={otpVerificando || otpInput.replace(/\D/g, "").length !== 6}
                  style={{
                    padding: "8px 16px",
                    fontSize: 12.5,
                    fontWeight: 700,
                    borderRadius: 8,
                    border: "none",
                    background: otpInput.replace(/\D/g, "").length === 6 ? "var(--stamp)" : "var(--line)",
                    color: otpInput.replace(/\D/g, "").length === 6 ? "#fff" : "var(--ink-soft)",
                    cursor: otpInput.replace(/\D/g, "").length === 6 && !otpVerificando ? "pointer" : "not-allowed",
                  }}
                >
                  {otpVerificando ? "Verificando…" : "Verificar y confirmar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ icon: Icon, title, danger = false, children }) {
  return (
    <div
      style={{
        background: "var(--card)",
        border: danger ? "1px solid rgba(239, 68, 68, 0.35)" : "1px solid var(--line)",
        borderRadius: 12,
        padding: "1.1rem",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <Icon size={15} style={{ color: danger ? "var(--stamp)" : "var(--ink-soft)" }} />
        <span
          className="despensa-tab-font"
          style={{ fontSize: 13.5, fontWeight: 600, color: danger ? "var(--stamp)" : "var(--ink)" }}
        >
          {title}
        </span>
      </div>
      {children}
    </div>
  );
}

