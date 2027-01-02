import React, { useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, signOut, getRedirectResult, GoogleAuthProvider } from "firebase/auth";
import { auth, workspaceAuth, financeOAuthAuth, ALLOWED_EMAIL, isOwnerUser, setCachedAccessToken, setCachedGmailAccessToken, setCachedContactsAccessToken, setCachedSheetsAccessToken, getCachedSheetsAccessToken, getOrRequestSheetsAccessToken, clearCachedAccessToken, clearCachedGmailAccessToken, clearCachedContactsAccessToken, clearCachedSheetsAccessToken } from "./firebase";
import { watchProducts, watchList, watchEntidades, watchContactos, watchConnectionStatus, watchMovimientos, watchPrestamos, watchCuentas, watchTarjetas, watchMembresias, watchFuentesIngreso, watchCategoriasGasto, watchPresupuestoAnual, watchContratos, watchTiposEntidad, watchCalendario, watchReportesSupermercado, watchActivos, watchMantenimientos, watchMetasAhorro, watchSeguros, watchHistorialCompras, watchOrdenesCompra, watchListaDeseos, watchListaRegalos, watchListaDeseosSheetConfig, saveListaDeseosSheetConfig, updateDeseo, importarDeseosBatch, watchVacaciones, watchDiezmoConfig, watchAhorroAutoConfig, watchRenovaciones, watchPuntos, watchPuntosHistorial, watchChecklistTodos, watchCategoriasPuntosConfig, watchIngresosPuntuales, watchAsignacionesExtraordinarias, evaluarCumplimientoQuincena, watchTopesAjusteConfig, evaluarAjustesPresupuesto, watchAjustesPresupuestoHistorial, evaluarInteresYMoraTarjeta, watchComprasProrateadas, evaluarExcedenteQuincena, watchSugerenciasInversion, watchDiasCobroConfig, watchHabitos, watchHabitosRegistro, evaluarPenalizacionHabito, watchHabitosPenalizaciones, evaluarVersiculoDiario, watchVersiculoHoy, setCurrentDbUser, inicializarEspacioUsuarioNuevo, watchUsuariosRegistrados, saveUserThemePreference, getUserThemePreference, watchPlanSuscripcion, sincronizarEstadoDuoUsuario, getDuoTitularEmail, setDuoSharedMemberStatus } from "./lib/db";
import { cargarConfigSheetDeseos, guardarConfigSheetDeseos, fetchDeseosFromGoogleSheet, fetchDeseosPublicoCSV, sincronizarItemsListaDeseos } from "./lib/googleSheetsDeseos";
import { DESEOS_INICIALES, STORAGE_KEY_DESEOS_SYNC_V2 } from "./lib/listaDeseos";
import { fechaHoyStr, obtenerVersiculoDelDia } from "./lib/versiculos";
import { obtenerConsejoDelDia } from "./lib/consejosFinancieros";
import { lanzarMonedasHaciaTrofeo } from "./lib/monedaVolando";
import { lanzarCoheteHaciaPuntos } from "./lib/coheteVolando";
import { reproducirSonidoCofre } from "./lib/sonidos";
import { watchCofresGanados, marcarCofreVisto, watchDatosCorporales, watchSaludMedicos, watchSaludControles, watchSaludIndicadores, toggleHabitoRegistro, recalcularPuntosTotal_fix20260905, verificarEstadoTodosPrestamos, watchRecompensas, watchEstrategiaDeudas, watchTipoCambioCache, registrarDisparoPedidoAutomatico, registrarPedidoFarmacia, updateTarjeta, sincronizarResumenProductosBancoPopular, syncTarjetaToBankBalances, sincronizarTarjeta6011Dic2026, sincronizarPrestamoBHDAbogados20261211, sincronizarPrestamoPT12_20261211, sincronizarPrestamoVana_20261214, watchNotifConfig, watchReportesQuincenaConfig, watchPushNotifConfig, watchLiquidezTarjetaConfig, watchPlanCombustible, getPresupuestoAnualOnce, getChecklistPeriodoOnce, encolarCorreoPresupuestoQuincena, addMovimiento, watchIngresosQuincenaReportados, watchProgramasLealtad } from "./lib/db";
import { CONTROL_LIQUIDEZ_TARJETA_DEFAULT } from "./lib/liquidezTarjetaQuincena";
import { reasegurarSuscripcionPush, sincronizarRecordatoriosPush } from "./lib/webPush";
import { evaluarEfectivoQuincena } from "./lib/efectivoQuincena";
import {
  capturarApplePayDesdeUrl,
  confirmarPendientesApplePayShortcut,
  construirPayloadMovimientoApplePay,
  eliminarPendientesLocalesApplePay,
  leerIdsImportadosApplePay,
  leerPendientesLocalesApplePay,
  leerPreferenciasApplePay,
  marcarIdsImportadosApplePay,
  obtenerPendientesApplePayShortcut,
} from "./lib/applePayShortcut";
import { evaluarPedidosAutomaticos } from "./lib/inventario";
import { periodoDeFecha } from "./lib/rachaHabito";
import { detectarRachaRota } from "./lib/rachaHabito";
import { cicloVencidoParaTarjeta } from "./lib/tarjetaCiclos";
import { aplicarBalancesTarjetas, balanceRegistradoValido } from "./lib/tarjetaBalance";
import { periodoActualConfigurado, periodoAdyacenteConfigurado, rangoFechasQuincenaConfigurado, evaluarEnvioUnDiaAntes } from "./lib/quincenaConfig";
import { calcularPresupuestoIngresosAnual } from "./lib/presupuestoIngreso";
import { construirPresupuestoDetalladoQuincena, construirAsuntoPresupuestoQuincena } from "./lib/presupuestoQuincenaReporte";
import { generarHtmlDashboardEmail } from "./lib/emailReporteQuincena";
import { periodoKey } from "./lib/racha";
import { calcularResumenQuincena, rangoFechasQuincena } from "./lib/quincenaResumen";
import { esMicrocreditoPrestamo } from "./lib/endeudamiento";
import { LoginScreen, AccessDeniedScreen } from "./components/Login.jsx";
import FirebaseErrorScreen from "./components/FirebaseErrorScreen.jsx";
import AccountMenu from "./components/AccountMenu.jsx";
import ConfirmDialogHost from "./components/ConfirmDialogHost.jsx";
import GlobalSearch from "./components/GlobalSearch.jsx";
import MobileMenu from "./components/MobileMenu.jsx";
import PullToRefresh from "./components/PullToRefresh.jsx";
import { Menu, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { SmartFinanceMark, SmartFinanceWordmark } from "./components/SmartFinanceLogo.jsx";
import Catalogo from "./components/Catalogo.jsx";
import Compras from "./components/Compras.jsx";
import { precargarImagenesProductos } from "./components/ProductoImagen.jsx";
import Finanzas from "./components/Finanzas.jsx";
import Vacaciones from "./components/Vacaciones.jsx";
import Entidades from "./components/Entidades.jsx";
import Contactos from "./components/Contactos.jsx";
import Movimientos from "./components/Movimientos.jsx";
import Prestamos from "./components/Prestamos.jsx";
import Cuentas from "./components/Cuentas.jsx";
import Tarjetas from "./components/Tarjetas.jsx";
import Membresias from "./components/Membresias.jsx";
import FuentesIngreso from "./components/FuentesIngreso.jsx";
import CategoriaGasto from "./components/CategoriaGasto.jsx";
import Inicio from "./components/Inicio.jsx";
import PlanCombustibleCard from "./components/PlanCombustibleCard.jsx";
import FeedAgentes from "./components/FeedAgentes.jsx";
import PresupuestoAnual from "./components/PresupuestoAnual.jsx";
import Contratos from "./components/Contratos.jsx";
import Inversion from "./components/Inversion.jsx";
import EstrategiaDeudas from "./components/EstrategiaDeudas.jsx";
import Calendario from "./components/Calendario.jsx";
import Activos from "./components/Activos.jsx";
import Ahorro from "./components/Ahorro.jsx";
import Seguros from "./components/Seguros.jsx";
import Renovaciones from "./components/Renovaciones.jsx";
import OrdenesCompra from "./components/OrdenesCompra.jsx";
import ListaDeseos from "./components/ListaDeseos.jsx";
import ListaRegalos from "./components/ListaRegalos.jsx";
import ChecklistPagos from "./components/ChecklistPagos.jsx";
import Configuracion from "./components/Configuracion.jsx";
import EscanearFactura from "./components/EscanearFactura.jsx";
import NotificationBell from "./components/NotificationBell.jsx";
import ModalResumenGastosNoPresupuestados from "./components/ModalResumenGastosNoPresupuestados.jsx";
import ModalReportarIngresoQuincena from "./components/ModalReportarIngresoQuincena.jsx";
import Puntos from "./components/Puntos.jsx";
import HabitTracker from "./components/HabitTracker.jsx";
import Salud from "./components/Salud.jsx";
import Wallet from "./components/Wallet.jsx";
import ProgramasLealtad from "./components/ProgramasLealtad.jsx";
import AgentesEspecializados from "./components/AgentesEspecializados.jsx";
import FondosSostenibles from "./components/FondosSostenibles.jsx";
import Sidebar from "./components/Sidebar.jsx";
import BottomNav from "./components/BottomNav.jsx";
import NotificacionesPage from "./components/NotificacionesPage.jsx";
import MiPerfil from "./components/MiPerfil.jsx";
import PerfilAgente from "./components/PerfilAgente.jsx";
import PerfilNegocio from "./components/PerfilNegocio.jsx";
import PanelNegocio from "./components/PanelNegocio.jsx";
import { EMPLEADOS_AGENTES } from "./lib/agentesConfig";
import { INFLUENCERS_PERFILES } from "./lib/influencersConfig";
import { NEGOCIOS_PERFILES, leerReservasNegocios, resolverNegocioDeAuthUser } from "./lib/negociosConfig";
import {
  registrarCuentaNegocioEnFirestore,
  sincronizarReservasPendientesConNegocio,
} from "./lib/negociosFirestore";
import { normalizarTema } from "./lib/themes";
import ErrorBoundary from "./components/ErrorBoundary.jsx";


const THEME_KEY = "smart-finance-theme";
const getUserThemeKey = (uid) => (uid ? `smart-finance-theme_${uid}` : THEME_KEY);
const SIDEBAR_KEY = "smart-finance-sidebar-collapsed";
const SIDEBAR_VISIBLE_KEY = "smart-finance-sidebar-visible";

const TITLES = {
  inicio: "Inicio",
  blog: "Blog",
  notificaciones: "Notificaciones",
  movimientos: "Movimientos",
  catalogo: "Catálogo",
  compras: "Compras",
  "dinero-cuentas": "Finanzas",
  entidades: "Entidades",
  contactos: "Contactos",
  cuentas: "Cuentas",
  prestamos: "Préstamos",
  tarjetas: "Tarjetas",
  membresias: "Membresías",
  contratos: "Contratos",
  ingresos: "Ingresos",
  "presupuesto-categoria-gasto": "Categoría de gasto",
  "presupuesto-metodologia": "Tipos y Metodología de Presupuesto",
  "presupuesto-mensual": "Presupuesto",
  inversion: "Inversión",
  "estrategia-deudas": "Estrategia de deudas",
  "checklist-pagos": "Checklist de pagos",
  combustible: "Abastecimiento de combustible",
  vacaciones: "Vacaciones",
  vuelos: "Consultar Vuelos",
  calendario: "Calendario",
  activos: "Activos",
  ahorro: "Ahorro",
  seguros: "Seguros",
  renovaciones: "Renovaciones y Trámites",
  puntos: "Puntos",
  lealtad: "Programas de lealtad",
  salud: "Salud y Chequeos",
  habitos: "Salud y Hábitos",
  agentes: "Agentes Especializados",
  "ordenes-compra": "Órdenes de compra",
  "lista-deseos": "Lista de deseos",
  "lista-regalos": "Lista de regalos",
  configuracion: "Configuración",
  perfil: "Mi perfil",
  "perfil-agente": "Perfil del agente",
  "perfil-negocio": "Perfil de negocio",
  "escanear-factura": "Registrar compra (factura)",
};

const ADMIN_ONLY_TABS = new Set([
  "compras",
  "catalogo",
  "ordenes-compra",
  "escanear-factura",
]);

function getInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved) return normalizarTema(saved);
  } catch (e) {
    // localStorage no disponible, seguimos con el valor por defecto
  }
  return "dark";
}

function getInitialCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "1";
  } catch (e) {
    return false;
  }
}

function getInitialSidebarVisible() {
  try {
    return localStorage.getItem(SIDEBAR_VISIBLE_KEY) !== "0";
  } catch (e) {
    return true;
  }
}

function SplashScreen({ caption = "Sincronizando espacio privado…" }) {
  return (
    <div className="despensa-loading-screen" role="status" aria-label="Cargando Smart Finance">
      <div className="despensa-loading-content">
        <div className="despensa-splash-logo-wrap">
          <SmartFinanceMark size={96} hasBox={false} />
        </div>
        <div className="despensa-splash-brand">
          <div className="despensa-tab-font despensa-splash-title">
            Smart<span style={{ color: "var(--sage)" }}>Finance</span>
          </div>
          <div className="despensa-splash-subtitle">
            Pequeños hábitos, grandes resultados
          </div>
        </div>
        <div className="despensa-loading-track" role="progressbar" aria-label="Cargando Smart Finance" aria-valuetext="Cargando">
          <span className="despensa-loading-indicator" />
        </div>
        <div className="despensa-loading-caption">{caption}</div>
      </div>
    </div>
  );
}

function leerParamsURL() {
  try {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    const year = parseInt(params.get("year"), 10);
    const month = parseInt(params.get("month"), 10);
    const quincena = params.get("quincena");
    if (tab === "checklist-pagos" && year && month && (quincena === "Q1" || quincena === "Q2")) {
      return { tab, periodo: { year, month, quincena } };
    }
    if (tab) return { tab, periodo: null };
    return null;
  } catch (e) {
    return null;
  }
}

export default function App() {
  const [authUser, setAuthUser] = useState(undefined); // undefined = cargando, null = sin sesión
  const [businessAuth, setBusinessAuth] = useState(null); // sesión de negocio en memoria (token + session)
  const esPropietario = isOwnerUser(authUser);
  const [tab, setTab] = useState(() => {
    const initialTab = leerParamsURL()?.tab || "inicio";
    if (initialTab === "presupuesto") return "presupuesto-mensual";
    if (initialTab === "presupuesto-flujo") return "inicio";
    return initialTab;
  });
  const [products, setProducts] = useState([]);
  const [list, setList] = useState([]);
  const [entidades, setEntidades] = useState([]);
  const [contactos, setContactos] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [prestamos, setPrestamos] = useState([]);
  const [cuentas, setCuentas] = useState([]);
  const [tarjetasGuardadas, setTarjetas] = useState([]);
  // Saldo de cada tarjeta = balance registrado + consumos − pagos posteriores.
  const tarjetas = useMemo(
    () => aplicarBalancesTarjetas(tarjetasGuardadas, movimientos),
    [tarjetasGuardadas, movimientos]
  );
  const [membresias, setMembresias] = useState([]);
  const [programasLealtad, setProgramasLealtad] = useState([]);
  const [fuentesIngreso, setFuentesIngreso] = useState([]);
  const [categoriasGasto, setCategoriasGasto] = useState([]);
  const [presupuestoAnual, setPresupuestoAnual] = useState({});
  const [contratos, setContratos] = useState([]);
  const [tiposEntidad, setTiposEntidad] = useState([]);
  const [eventos, setEventos] = useState([]);
  const [reportesSupermercado, setReportesSupermercado] = useState([]);
  const [activos, setActivos] = useState([]);
  const [mantenimientos, setMantenimientos] = useState([]);
  const [metasAhorro, setMetasAhorro] = useState([]);
  const [seguros, setSeguros] = useState([]);
  const [renovaciones, setRenovaciones] = useState([]);
  const [ingresosPuntuales, setIngresosPuntuales] = useState([]);
  const [asignacionesExtraordinarias, setAsignacionesExtraordinarias] = useState([]);
  const [historialCompras, setHistorialCompras] = useState([]);
  const [ordenesCompra, setOrdenesCompra] = useState([]);
  const [listaDeseos, setListaDeseos] = useState([]);
  const [listaDeseosLoaded, setListaDeseosLoaded] = useState(false);
  const [listaRegalos, setListaRegalos] = useState([]);
  const [deseosSheetConfig, setDeseosSheetConfig] = useState(() => cargarConfigSheetDeseos());
  const [deseosSheetConfigLoaded, setDeseosSheetConfigLoaded] = useState(false);
  const [deseosSheetSyncing, setDeseosSheetSyncing] = useState(false);
  const [deseosSheetNeedsAuth, setDeseosSheetNeedsAuth] = useState(false);
  const [deseosSheetError, setDeseosSheetError] = useState(null);
  const [deseosToast, setDeseosToast] = useState(null);
  const listaDeseosRef = useRef([]);
  const deseosSheetSyncEnCursoRef = useRef(false);
  const deseosUltimoCheckRef = useRef(0);
  const deseosAvisoPrivadoMostradoRef = useRef(false);
  const [vacaciones, setVacaciones] = useState([]);
  const [diezmoConfig, setDiezmoConfig] = useState(undefined);
  const [ahorroAutoConfig, setAhorroAutoConfig] = useState(undefined);
  const [puntos, setPuntos] = useState(0);
  const puntosAnteriores = useRef(null);
  const [puntosHistorial, setPuntosHistorial] = useState([]);
  const [estrategiaDeudas, setEstrategiaDeudas] = useState({});
  const [tipoCambio, setTipoCambio] = useState(null);
  const [recompensas, setRecompensas] = useState({});
  const [checklistTodos, setChecklistTodos] = useState({});
  const [categoriasPuntos, setCategoriasPuntos] = useState([]);
  const [topesAjuste, setTopesAjuste] = useState({});
  const [ajustesPresupuesto, setAjustesPresupuesto] = useState([]);
  const [comprasProrateadas, setComprasProrateadas] = useState([]);
  const [sugerenciasInversion, setSugerenciasInversion] = useState([]);
  const [diasCobro, setDiasCobro] = useState([15, 30]);
  const [liquidezTarjetaConfig, setLiquidezTarjetaConfig] = useState(CONTROL_LIQUIDEZ_TARJETA_DEFAULT);
  const [planCombustible, setPlanCombustible] = useState(null);
  const [habitos, setHabitos] = useState([]);
  const [habitosRegistro, setHabitosRegistro] = useState([]);
  const [datosCorporales, setDatosCorporales] = useState(null);
  const [saludMedicos, setSaludMedicos] = useState([]);
  const [saludControles, setSaludControles] = useState([]);
  const [saludIndicadores, setSaludIndicadores] = useState([]);

  const [habitosPenalizaciones, setHabitosPenalizaciones] = useState([]);
  const [versiculoHoy, setVersiculoHoy] = useState(null);
  const [cofresGanados, setCofresGanados] = useState([]);
  const [cofreParaMostrar, setCofreParaMostrar] = useState(null);
  const cofresCerradosLocalmente = useRef(new Set());
  const [showVersiculoModal, setShowVersiculoModal] = useState(false);
  const [showConsejoModal, setShowConsejoModal] = useState(false);
  const [showModalGastosNoPresupuestados, setShowModalGastosNoPresupuestados] = useState(false);
  const [ingresosReportados, setIngresosReportados] = useState([]);
  const [showModalReportarIngresoDeepLink, setShowModalReportarIngresoDeepLink] = useState(false);
  const [checklistPeriodoInicial, setChecklistPeriodoInicial] = useState(() => leerParamsURL()?.periodo || null);
  const [autoOpenOrdenId, setAutoOpenOrdenId] = useState(null);
  const [ordenParaFacturaId, setOrdenParaFacturaId] = useState(null);
  const [highlightId, setHighlightId] = useState(null);
  const [prestamosFiltroEndeudamiento, setPrestamosFiltroEndeudamiento] = useState(false);
  const [perfilAgenteId, setPerfilAgenteId] = useState("asistente-personal");
  const [perfilAgenteReturnTab, setPerfilAgenteReturnTab] = useState("inicio");
  const [perfilNegocioId, setPerfilNegocioId] = useState("el-nido");
  const [perfilNegocioReturnTab, setPerfilNegocioReturnTab] = useState("inicio");
  const [perfilNegocioOpts, setPerfilNegocioOpts] = useState({ tabInicial: "menu", abrirReserva: false, nonce: 0 });
  const [agenteChatInicial, setAgenteChatInicial] = useState(null);
  const [focusProductId, setFocusProductId] = useState(null);
  const [presupuestoYear, setPresupuestoYear] = useState(() => new Date().getFullYear());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [synced, setSynced] = useState(null);
  const [theme, setTheme] = useState(getInitialTheme);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(getInitialCollapsed);
  const [sidebarVisible, setSidebarVisible] = useState(getInitialSidebarVisible);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [planActual, setPlanActual] = useState(null);
  const [duoSyncVersion, setDuoSyncVersion] = useState(0);
  const [duoInfo, setDuoInfo] = useState({ esDuo: false, titularEmail: null });
  const [notifEmailConfig, setNotifEmailConfig] = useState(null);
  const [reportesQuincenaConfig, setReportesQuincenaConfig] = useState(undefined);
  const [pushNotifConfig, setPushNotifConfig] = useState(undefined);
  const envioPresupuestoEnCursoRef = useRef(false);
  const mainRef = useRef(null);
  const [mobileHeaderScrolled, setMobileHeaderScrolled] = useState(false);

  useEffect(() => {
    listaDeseosRef.current = listaDeseos || [];
  }, [listaDeseos]);

  const scrollToTop = () => {
    if (mainRef.current) {
      mainRef.current.scrollTo({ top: 0, behavior: "auto" });
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const seleccionarModo = (nuevoModo) => {
    setTheme(normalizarTema(nuevoModo));
  };

  useEffect(() => {
    const modo = normalizarTema(theme);
    document.documentElement.setAttribute("data-theme", modo);
    document.documentElement.classList.toggle("dark", modo === "dark");
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", modo === "dark" ? "#18191a" : "#f0f2f5");
    }
    try {
      localStorage.setItem(THEME_KEY, modo);
      if (authUser?.uid) {
        localStorage.setItem(getUserThemeKey(authUser.uid), modo);
        saveUserThemePreference(authUser.uid, modo);
      }
    } catch (e) {
      // si falla el guardado, el modo sigue funcionando solo en esta sesión
    }
  }, [theme, authUser]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed ? "1" : "0");
    } catch (e) {
      // si falla el guardado, la preferencia sigue funcionando solo en esta sesión
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_VISIBLE_KEY, sidebarVisible ? "1" : "0");
    } catch (e) {
      // La preferencia sigue funcionando durante esta sesión.
    }
  }, [sidebarVisible]);

  const toggleTheme = () => setTheme((t) => (normalizarTema(t) === "dark" ? "light" : "dark"));

  useEffect(() => {
    if (!highlightId) return;
    const id = highlightId;
    const timer = setTimeout(() => {
      const el = document.querySelector(`[data-record-id="${CSS.escape(id)}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("despensa-highlight");
        setTimeout(() => el.classList.remove("despensa-highlight"), 2400);
      }
      setHighlightId(null);
    }, 200);
    return () => clearTimeout(timer);
  }, [highlightId, tab]);



  const seleccionarTab = (tabId) => {
    setPrestamosFiltroEndeudamiento(false);
    scrollToTop();
    if (!esPropietario && ADMIN_ONLY_TABS.has(tabId)) {
      setTab("inicio");
      return;
    }
    if (tabId === "presupuesto" || tabId === "presupuesto-mensual") {
      setPresupuestoYear(new Date().getFullYear());
      setTab("presupuesto-mensual");
      return;
    }
    if (tabId === "presupuesto-metodologia") {
      setPresupuestoYear(new Date().getFullYear());
      setTab("presupuesto-metodologia");
      return;
    }
    setTab(tabId);
  };

  const abrirPerfilAgente = (agenteId) => {
    const safeId = INFLUENCERS_PERFILES[agenteId]
      ? agenteId
      : agenteId === "compras" && !esPropietario
        ? "valeria-cruz"
        : EMPLEADOS_AGENTES[agenteId]
          ? agenteId
          : "valeria-cruz";
    if (tab !== "perfil-agente") {
      setPerfilAgenteReturnTab(tab || "inicio");
    }
    setPerfilAgenteId(safeId);
    setTab("perfil-agente");
    scrollToTop();
  };

  const abrirPerfilNegocio = (negocioId = "el-nido", opts = {}) => {
    const safeId = NEGOCIOS_PERFILES[negocioId] ? negocioId : "el-nido";
    if (tab !== "perfil-negocio") {
      setPerfilNegocioReturnTab(tab || "inicio");
    }
    setPerfilNegocioId(safeId);
    setPerfilNegocioOpts({
      tabInicial: opts?.tabInicial || "menu",
      abrirReserva: Boolean(opts?.abrirReserva),
      nonce: Date.now(),
    });
    setTab("perfil-negocio");
    scrollToTop();
  };

  useEffect(() => {
    if (authUser && !esPropietario && ADMIN_ONLY_TABS.has(tab)) {
      setTab("inicio");
    }
  }, [tab, authUser, esPropietario]);

  const handleNavigate = (tabId, periodoObjetivo, productId) => {
    if (tabId === "gastos-no-presupuestados-modal") {
      setShowModalGastosNoPresupuestados(true);
      return;
    }
    if (tabId === "consejo-modal") {
      setShowConsejoModal(true);
      return;
    }
    if (tabId === "versiculo-modal") {
      setShowVersiculoModal(true);
      // Al abrir el versículo del día, marca automáticamente el hábito
      // "Lectura de la Biblia" como cumplido hoy (si existe y aún no se
      // había marcado) — así no hay que hacerlo aparte.
      const habitoBiblia = (habitos || []).find((h) => h.nombre.trim().toLowerCase() === "lectura de la biblia");
      if (habitoBiblia) {
        const periodoActual = periodoDeFecha(habitoBiblia.frecuencia || "Diario", new Date());
        const yaMarcado = (habitosRegistro || []).some((r) => r.habitoId === habitoBiblia.id && r.fecha === periodoActual);
        if (!yaMarcado) {
          toggleHabitoRegistro(habitoBiblia.id, periodoActual, habitoBiblia.nombre).catch((err) =>
            console.error("No se pudo marcar el hábito de lectura bíblica:", err)
          );
        }
      }
      return;
    }
    if (tabId === "agentes" && periodoObjetivo?.agenteId) {
      setAgenteChatInicial(periodoObjetivo.agenteId);
      seleccionarTab("agentes");
      return;
    }
    seleccionarTab(tabId);
    if (periodoObjetivo) setChecklistPeriodoInicial(periodoObjetivo);
    if (productId) setFocusProductId(productId);
  };
  const handleSearchNavigate = (tabId, recordId) => {
    seleccionarTab(tabId);
    if (recordId) setHighlightId(recordId);
  };
  const toggleSidebar = () => setSidebarCollapsed((c) => !c);

  const resetUserState = () => {
    setProducts([]);
    setList([]);
    setEntidades([]);
    setContactos([]);
    setMovimientos([]);
    setPrestamos([]);
    setCuentas([]);
    setTarjetas([]);
    setMembresias([]);
    setProgramasLealtad([]);
    setFuentesIngreso([]);
    setCategoriasGasto([]);
    setContratos([]);
    setTiposEntidad([]);
    setEventos([]);
    setReportesSupermercado([]);
    setActivos([]);
    setMantenimientos([]);
    setMetasAhorro([]);
    setSeguros([]);
    setRenovaciones([]);
    setIngresosPuntuales([]);
    setIngresosReportados([]);
    setAsignacionesExtraordinarias([]);
    setHistorialCompras([]);
    setOrdenesCompra([]);
    setListaDeseos([]);
    setListaDeseosLoaded(false);
    setListaRegalos([]);
    setDeseosSheetConfigLoaded(false);
    setDeseosSheetError(null);
    setDeseosSheetNeedsAuth(false);
    deseosUltimoCheckRef.current = 0;
    deseosAvisoPrivadoMostradoRef.current = false;
    setVacaciones([]);
    setSaludMedicos([]);
    setSaludControles([]);
    setSaludIndicadores([]);
    setPresupuestoAnual(null);
    setApplePayPendientes([]);
    setApplePayAviso(null);
    setLiquidezTarjetaConfig(CONTROL_LIQUIDEZ_TARJETA_DEFAULT);
  };

  const [applePayPendientes, setApplePayPendientes] = useState([]);
  const [applePayAviso, setApplePayAviso] = useState(null);
  const applePaySyncLockRef = useRef(false);
  const applePayUrlTxRef = useRef(null);
  const tarjetasRef = useRef([]);
  const categoriasGastoRef = useRef([]);

  useEffect(() => {
    tarjetasRef.current = tarjetas;
  }, [tarjetas]);

  useEffect(() => {
    categoriasGastoRef.current = categoriasGasto;
  }, [categoriasGasto]);

  // Captura inmediata si el iPhone abrió la app mediante el modo alternativo "Abrir URL" (?applepay=1...)
  useEffect(() => {
    const captured = capturarApplePayDesdeUrl();
    if (captured) {
      applePayUrlTxRef.current = captured;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const conLimiteTiempo = (promesa, ms, fallbackValue) => {
      let timer;
      return Promise.race([
        promesa,
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(fallbackValue), ms);
        }),
      ]).finally(() => clearTimeout(timer));
    };

    const authFallbackTimer = setTimeout(() => {
      if (!cancelled) {
        setAuthUser((prev) => (prev === undefined ? null : prev));
        setLoading(false);
      }
    }, 8000);

    getRedirectResult(auth)
      .then((result) => {
        if (result) {
          const cred = GoogleAuthProvider.credentialFromResult(result);
          if (cred?.accessToken) setCachedAccessToken(cred.accessToken);
        }
      })
      .catch((err) => {
        try {
          sessionStorage.setItem("smart-finance-auth-error", err.message || String(err));
        } catch (e) {
          // sessionStorage no disponible, el error simplemente no se muestra
        }
      });

    const procesarRedirectWorkspace = (result) => {
      if (!result) return;
      const cred = GoogleAuthProvider.credentialFromResult(result);
      if (cred?.accessToken) {
        setCachedContactsAccessToken(cred.accessToken);
        setCachedGmailAccessToken(cred.accessToken, true);
        setCachedSheetsAccessToken(cred.accessToken);
      }
      try {
        const redirectTab = sessionStorage.getItem("smart-finance-redirect-tab");
        if (redirectTab) {
          sessionStorage.removeItem("smart-finance-redirect-tab");
          setTab(redirectTab);
        }
      } catch {}
    };

    getRedirectResult(workspaceAuth)
      .then(procesarRedirectWorkspace)
      .catch((err) => {
        console.warn("Redirección de Workspace Auth no completada:", err?.code || err?.message);
      });

    getRedirectResult(financeOAuthAuth)
      .then(procesarRedirectWorkspace)
      .catch((err) => {
        console.warn("Redirección de Finance OAuth no completada:", err?.code || err?.message);
      });

    const unsub = onAuthStateChanged(auth, async (user) => {
      clearTimeout(authFallbackTimer);
      if (cancelled) return;

      if (!user) {
        clearCachedAccessToken();
        clearCachedGmailAccessToken();
        clearCachedContactsAccessToken();
        clearCachedSheetsAccessToken();
        setCurrentDbUser(null);
        setDuoSharedMemberStatus(false);
        setDuoInfo({ esDuo: false, titularEmail: null });
        setAuthUser(null);
        setLoading(false);
        resetUserState();
        setDuoSyncVersion((v) => v + 1);
        return;
      }

      // Si es una cuenta de negocio (ej. restaurante El Nido), abrir directamente su portal sin inicializar espacio personal
      const bizId = resolverNegocioDeAuthUser(user);
      if (bizId) {
        resetUserState();
        setCurrentDbUser(null);
        setDuoSharedMemberStatus(false);
        setDuoInfo({ esDuo: false, titularEmail: null });
        registrarCuentaNegocioEnFirestore(user, bizId).catch(() => {});
        setAuthUser(user);
        setLoading(false);
        return;
      }

      // Sincronizar en segundo plano cualquier reserva local pendiente hacia El Nido en Firestore
      sincronizarReservasPendientesConNegocio("el-nido", leerReservasNegocios(), user).catch(() => {});

      // Limpiar estados anteriores inmediatamente antes de suscribirse a los del nuevo usuario
      resetUserState();
      setLoading(true);
      setCurrentDbUser(user);

      // 1. Sincronizar estado Dúo con límite de tiempo para que una lectura lenta nunca congele el arranque
      let infoDuo = { esDuo: false };
      try {
        infoDuo = await conLimiteTiempo(
          sincronizarEstadoDuoUsuario(user),
          4000,
          { esDuo: false }
        );
        if (cancelled) return;
        setDuoInfo(infoDuo || { esDuo: false });
      } catch (err) {
        console.error("Error sincronizando estado Plan Dúo:", err);
      }

      // 2. Inicializar espacio (en segundo plano para el propietario; con timeout para usuarios nuevos)
      if (isOwnerUser(user)) {
        inicializarEspacioUsuarioNuevo(user).catch((err) => {
          console.error("Error al actualizar perfil de propietario:", err);
        });
      } else {
        try {
          await conLimiteTiempo(inicializarEspacioUsuarioNuevo(user), 4000, undefined);
        } catch (err) {
          console.error("Error al preparar espacio multi-usuario:", err);
        }
      }

      if (cancelled) return;

      // 3. Activar usuario autenticado
      setAuthUser(user);
      setDuoSyncVersion((v) => v + 1);

      // Cargar y aplicar el modo oscuro/normal exclusivo de este usuario (sin bloquear el inicio)
      try {
        const userKey = getUserThemeKey(user.uid);
        let userSaved = localStorage.getItem(userKey);
        if (!userSaved) {
          const remoteTheme = await conLimiteTiempo(getUserThemePreference(user.uid), 4000, null);
          if (remoteTheme) {
            userSaved = normalizarTema(remoteTheme);
            try {
              localStorage.setItem(userKey, userSaved);
            } catch (e) {}
          }
        }
        if (!cancelled && userSaved) {
          setTheme(normalizarTema(userSaved));
        }
      } catch (err) {
        console.warn("Error cargando preferencia de modo del usuario:", err);
      }
    });
    return () => {
      cancelled = true;
      clearTimeout(authFallbackTimer);
      unsub();
    };
  }, []);

  useEffect(() => {
    const handlePlanChanged = () => {
      resetUserState();
      setDuoSyncVersion((v) => v + 1);
    };
    window.addEventListener("smart-finance-plan-changed", handlePlanChanged);
    return () => window.removeEventListener("smart-finance-plan-changed", handlePlanChanged);
  }, []);

  const negocioAutenticadoId = resolverNegocioDeAuthUser(authUser);
  const authorized = Boolean(authUser) && !negocioAutenticadoId;

  useEffect(() => {
    if (!authorized || loading) {
      setMobileHeaderScrolled(false);
      return undefined;
    }
    const actualizarScrollHeader = () => {
      const yWindow = window.scrollY || document.documentElement?.scrollTop || document.body?.scrollTop || 0;
      const yMain = mainRef.current?.scrollTop || 0;
      const scrolled = Math.max(yWindow, yMain) > 8;
      setMobileHeaderScrolled((prev) => (prev === scrolled ? prev : scrolled));
    };
    actualizarScrollHeader();
    window.addEventListener("scroll", actualizarScrollHeader, { passive: true });
    const mainEl = mainRef.current;
    mainEl?.addEventListener("scroll", actualizarScrollHeader, { passive: true });
    return () => {
      window.removeEventListener("scroll", actualizarScrollHeader);
      mainEl?.removeEventListener("scroll", actualizarScrollHeader);
    };
  }, [authorized, loading, tab]);

  const fechaHoy = (() => {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  })();

  useEffect(() => {
    if (!authorized) return;
    const syncTimeout = setTimeout(() => {
      setLoading(false);
    }, 6000);
    const handleError = (err) => {
      clearTimeout(syncTimeout);
      setError(err.message || String(err));
      setLoading(false);
    };
    const unsubProducts = watchProducts((p) => {
      clearTimeout(syncTimeout);
      setProducts(p);
      setLoading(false);
      precargarImagenesProductos((p || []).map((item) => item?.imageUrl));
    }, handleError);
    const unsubList = watchList(setList, handleError);
    const unsubEntidades = watchEntidades(setEntidades, handleError);
    const unsubContactos = watchContactos(setContactos, handleError);
    const unsubMovimientos = watchMovimientos(setMovimientos, handleError);
    const unsubPrestamos = watchPrestamos(setPrestamos, handleError);
    const unsubCuentas = watchCuentas(setCuentas, handleError);
    const unsubTarjetas = watchTarjetas(setTarjetas, handleError);
    const unsubMembresias = watchMembresias(setMembresias, handleError);
    const unsubProgramasLealtad = watchProgramasLealtad(setProgramasLealtad, handleError);
    const unsubFuentesIngreso = watchFuentesIngreso(setFuentesIngreso, handleError);
    const unsubCategoriasGasto = watchCategoriasGasto(setCategoriasGasto, handleError);
    const unsubContratos = watchContratos(setContratos, handleError);
    const unsubTiposEntidad = watchTiposEntidad(setTiposEntidad, handleError);
    const unsubCalendario = watchCalendario(setEventos, handleError);
    const unsubReportesSuper = watchReportesSupermercado(setReportesSupermercado, handleError);
    const unsubActivos = watchActivos(setActivos, handleError);
    const unsubMantenimientos = watchMantenimientos(setMantenimientos, handleError);
    const unsubMetasAhorro = watchMetasAhorro(setMetasAhorro, handleError);
    const unsubSeguros = watchSeguros(setSeguros, handleError);
    const unsubRenovaciones = watchRenovaciones(setRenovaciones, handleError);
    const unsubIngresosPuntuales = watchIngresosPuntuales(setIngresosPuntuales, handleError);
    const unsubIngresosReportados = watchIngresosQuincenaReportados(setIngresosReportados, handleError);
    const unsubAsignacionesExtraordinarias = watchAsignacionesExtraordinarias(setAsignacionesExtraordinarias, handleError);
    const unsubHistorialCompras = watchHistorialCompras(setHistorialCompras, handleError);
    const unsubOrdenesCompra = watchOrdenesCompra(setOrdenesCompra, handleError);
    const unsubListaDeseos = watchListaDeseos((items) => {
      setListaDeseos(items);
      setListaDeseosLoaded(true);
    }, handleError);
    const unsubListaRegalos = watchListaRegalos(setListaRegalos, handleError);
    const unsubDeseosSheetConfig = watchListaDeseosSheetConfig((remoteCfg) => {
      if (remoteCfg?.spreadsheetId) {
        setDeseosSheetConfig(remoteCfg);
        guardarConfigSheetDeseos(remoteCfg);
      } else {
        const localCfg = cargarConfigSheetDeseos();
        if (localCfg?.spreadsheetId) {
          setDeseosSheetConfig(localCfg);
          saveListaDeseosSheetConfig(localCfg).catch(() => {});
        } else {
          setDeseosSheetConfig(null);
        }
      }
      setDeseosSheetConfigLoaded(true);
    }, () => {
      setDeseosSheetConfig(cargarConfigSheetDeseos());
      setDeseosSheetConfigLoaded(true);
    });
    const unsubVacaciones = watchVacaciones(setVacaciones, handleError);
    const unsubDiezmo = watchDiezmoConfig(setDiezmoConfig, handleError);
    const unsubAhorroAuto = watchAhorroAutoConfig(setAhorroAutoConfig, handleError);
    const unsubPuntos = watchPuntos((val) => {
      setPuntos(val);
      if (puntosAnteriores.current !== null) {
        const delta = val - puntosAnteriores.current;
        if (delta > 0) {
          const origenX = window.__ultimoClickPuntosX || (window.innerWidth / 2);
          const origenY = window.__ultimoClickPuntosY || (window.innerHeight * 0.65);
          lanzarMonedasHaciaTrofeo(origenX, origenY, delta);
        }
      }
      puntosAnteriores.current = val;
    }, handleError);
    const unsubPuntosHistorial = watchPuntosHistorial(setPuntosHistorial, handleError);
    const unsubEstrategiaDeudas = watchEstrategiaDeudas(setEstrategiaDeudas, handleError);
    const unsubTipoCambio = watchTipoCambioCache((data) => setTipoCambio(data?.rates?.USD || null), handleError);
    const unsubRecompensas = watchRecompensas(setRecompensas, handleError);
    const unsubChecklistTodos = watchChecklistTodos(setChecklistTodos, handleError);
    const unsubCategoriasPuntos = watchCategoriasPuntosConfig(setCategoriasPuntos, handleError);
    const unsubTopesAjuste = watchTopesAjusteConfig(setTopesAjuste, handleError);
    const unsubAjustesPresupuesto = watchAjustesPresupuestoHistorial(setAjustesPresupuesto, handleError);
    const unsubComprasProrateadas = watchComprasProrateadas(setComprasProrateadas, handleError);
    const unsubSugerenciasInversion = watchSugerenciasInversion(setSugerenciasInversion, handleError);
    const unsubDiasCobro = watchDiasCobroConfig(setDiasCobro, handleError);
    const unsubLiquidezTarjeta = watchLiquidezTarjetaConfig(setLiquidezTarjetaConfig, handleError);
    const unsubPlanCombustible = watchPlanCombustible(setPlanCombustible, handleError);
    const unsubHabitos = watchHabitos(setHabitos, handleError);
    const unsubHabitosRegistro = watchHabitosRegistro(setHabitosRegistro, handleError);
    const unsubDatosCorporales = watchDatosCorporales(setDatosCorporales, handleError);
    const unsubSaludMedicos = watchSaludMedicos(setSaludMedicos, handleError);
    const unsubSaludControles = watchSaludControles(setSaludControles, handleError);
    const unsubSaludIndicadores = watchSaludIndicadores(setSaludIndicadores, handleError);

    const unsubHabitosPenalizaciones = watchHabitosPenalizaciones(setHabitosPenalizaciones, handleError);
    const unsubVersiculoHoy = watchVersiculoHoy(fechaHoyStr(), setVersiculoHoy, handleError);
    const unsubCofresGanados = watchCofresGanados(setCofresGanados, handleError);
    const unsubPlan = watchPlanSuscripcion(authUser, (nuevoPlan) => {
      setPlanActual(nuevoPlan);
      if (authUser && !isOwnerUser(authUser)) {
        if (nuevoPlan?.planId === "individual") {
          setDuoSharedMemberStatus(false);
          setDuoInfo({ esDuo: false, titularEmail: null });
        } else {
          const emailLower = (authUser.email || "").toLowerCase().trim();
          const esPareja = nuevoPlan?.planId === "duo" && Array.isArray(nuevoPlan?.miembros) &&
            nuevoPlan.miembros.some((m) => m.email?.toLowerCase().trim() === emailLower);
          if (esPareja) {
            setDuoSharedMemberStatus(true);
            setDuoInfo({ esDuo: true, titularEmail: nuevoPlan.titularEmail || OWNER_EMAIL });
          } else {
            setDuoSharedMemberStatus(false);
            setDuoInfo({ esDuo: false, titularEmail: null });
          }
        }
      }
    }, handleError);
    const unsubNotifEmail = watchNotifConfig(setNotifEmailConfig, handleError);
    const unsubReportesQuincena = watchReportesQuincenaConfig(setReportesQuincenaConfig, handleError);
    const unsubPushNotif = watchPushNotifConfig(setPushNotifConfig, handleError);
    const unsubStatus = watchConnectionStatus(setSynced);
    return () => {
      unsubProducts();
      unsubList();
      unsubEntidades();
      unsubContactos();
      unsubMovimientos();
      unsubPrestamos();
      unsubCuentas();
      unsubTarjetas();
      unsubMembresias();
      unsubProgramasLealtad();
      unsubFuentesIngreso();
      unsubCategoriasGasto();
      unsubContratos();
      unsubTiposEntidad();
      unsubCalendario();
      unsubReportesSuper();
      unsubActivos();
      unsubMantenimientos();
      unsubMetasAhorro();
      unsubSeguros();
      unsubRenovaciones();
      unsubIngresosPuntuales();
      unsubIngresosReportados();
      unsubAsignacionesExtraordinarias();
      unsubHistorialCompras();
      unsubOrdenesCompra();
      unsubListaDeseos();
      unsubListaRegalos();
      unsubDeseosSheetConfig();
      unsubVacaciones();
      unsubDiezmo();
      unsubAhorroAuto();
      unsubPuntos();
      unsubPuntosHistorial();
      unsubEstrategiaDeudas();
      unsubTipoCambio();
      unsubRecompensas();
      unsubChecklistTodos();
      unsubCategoriasPuntos();
      unsubTopesAjuste();
      unsubAjustesPresupuesto();
      unsubComprasProrateadas();
      unsubSugerenciasInversion();
      unsubDiasCobro();
      unsubLiquidezTarjeta();
      unsubPlanCombustible();
      unsubHabitos();
      unsubHabitosRegistro();
      unsubDatosCorporales();
      unsubSaludMedicos();
      unsubSaludControles();
      unsubSaludIndicadores();

      unsubHabitosPenalizaciones();
      unsubVersiculoHoy();
      unsubCofresGanados();
      unsubPlan();
      unsubNotifEmail();
      unsubReportesQuincena();
      unsubPushNotif();
      unsubStatus();
      clearTimeout(syncTimeout);
    };
  }, [authorized, duoSyncVersion]);

  const sincronizarApplePayShortcut = async ({ force = false } = {}) => {
    if (!authorized || applePaySyncLockRef.current) return;
    applePaySyncLockRef.current = true;
    try {
      const importadosLocal = leerIdsImportadosApplePay();
      const listaEntrante = [];

      const pendientesLocal = leerPendientesLocalesApplePay();
      if (pendientesLocal.length > 0) {
        listaEntrante.push(...pendientesLocal);
      }

      if (applePayUrlTxRef.current) {
        if (!listaEntrante.some((item) => item.id === applePayUrlTxRef.current.id)) {
          listaEntrante.push(applePayUrlTxRef.current);
        }
        applePayUrlTxRef.current = null;
      }

      try {
        const res = await obtenerPendientesApplePayShortcut();
        if (Array.isArray(res?.pendientes)) {
          for (const item of res.pendientes) {
            if (item?.id && !listaEntrante.some((x) => x.id === item.id)) {
              listaEntrante.push(item);
            }
          }
        }
      } catch {
        // En hosting estático o sin conexión al backend se omite silenciosamente
      }

      const nuevos = listaEntrante.filter((tx) => tx && tx.id && !importadosLocal.has(tx.id));
      if (nuevos.length === 0) {
        if (force) {
          setApplePayPendientes((prev) => prev.filter((item) => !importadosLocal.has(item.id)));
        }
        return;
      }

      const prefs = leerPreferenciasApplePay();
      const autoImportados = [];
      const idsParaConfirmarServidor = [];
      const idsLocalesProcesados = [];
      const pendientesManual = [];

      for (const tx of nuevos) {
        if (!prefs.autoImportar) {
          pendientesManual.push(tx);
          continue;
        }
        try {
          const payload = construirPayloadMovimientoApplePay(tx, {
            tarjetas: tarjetasRef.current,
            categoriasGasto: categoriasGastoRef.current,
            tarjetaDefaultId: prefs.tarjetaDefaultId,
          });
          await addMovimiento(payload);
          autoImportados.push({ tx, payload });
          if (tx.origen === "apple-pay-url") {
            idsLocalesProcesados.push(tx.id);
          } else {
            idsParaConfirmarServidor.push(tx.id);
          }
        } catch (err) {
          pendientesManual.push({
            ...tx,
            errorMotivo: err?.message || "Requiere confirmar categoría o puntos antes de registrar.",
          });
        }
      }

      if (autoImportados.length > 0) {
        marcarIdsImportadosApplePay(autoImportados.map((a) => a.tx.id));
        if (idsLocalesProcesados.length > 0) {
          eliminarPendientesLocalesApplePay(idsLocalesProcesados);
        }
        if (idsParaConfirmarServidor.length > 0) {
          confirmarPendientesApplePayShortcut(idsParaConfirmarServidor).catch(() => {});
        }
        const primero = autoImportados[0];
        const simbolo = primero.tx.moneda === "USD" ? "US$" : "RD$";
        const textoAviso =
          autoImportados.length === 1
            ? `Apple Pay registrado: ${primero.tx.comercio} · ${simbolo} ${Number(primero.tx.monto).toLocaleString("es")} (${primero.payload.category})`
            : `Se registraron ${autoImportados.length} pagos nuevos de Apple Pay en tus Movimientos.`;
        setApplePayAviso(textoAviso);
        window.setTimeout(() => {
          setApplePayAviso((prev) => (prev === textoAviso ? null : prev));
        }, 7000);
      }

      if (pendientesManual.length > 0) {
        setApplePayPendientes((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          const merged = [...prev];
          for (const item of pendientesManual) {
            if (!seen.has(item.id)) {
              merged.unshift(item);
              seen.add(item.id);
            }
          }
          return merged;
        });
      }
    } finally {
      applePaySyncLockRef.current = false;
    }
  };

  const handleConfirmApplePayItem = async (tx, { categoriaOverride = "" } = {}) => {
    const prefs = leerPreferenciasApplePay();
    const payload = construirPayloadMovimientoApplePay(tx, {
      tarjetas: tarjetasRef.current,
      categoriasGasto: categoriasGastoRef.current,
      tarjetaDefaultId: prefs.tarjetaDefaultId,
      categoriaOverride,
    });
    await addMovimiento(payload);
    marcarIdsImportadosApplePay([tx.id]);
    if (tx.origen === "apple-pay-url") {
      eliminarPendientesLocalesApplePay([tx.id]);
    } else {
      confirmarPendientesApplePayShortcut([tx.id]).catch(() => {});
    }
    setApplePayPendientes((prev) => prev.filter((item) => item.id !== tx.id));
  };

  const handleDismissApplePayItem = async (tx) => {
    marcarIdsImportadosApplePay([tx.id]);
    if (tx.origen === "apple-pay-url") {
      eliminarPendientesLocalesApplePay([tx.id]);
    } else {
      confirmarPendientesApplePayShortcut([tx.id]).catch(() => {});
    }
    setApplePayPendientes((prev) => prev.filter((item) => item.id !== tx.id));
  };

  useEffect(() => {
    if (!authorized || loading) return undefined;
    const initTimer = window.setTimeout(() => {
      sincronizarApplePayShortcut();
    }, 650);
    const onFocus = () => {
      sincronizarApplePayShortcut();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        sincronizarApplePayShortcut();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [authorized, loading]);

  // Sincronización automática de la Lista de Deseos desde Google Sheets al abrir la app o volver a ella
  const ejecutarSincronizacionDeseosSheet = async ({
    configObjetivo = null,
    interactivo = false,
    silencioso = false,
  } = {}) => {
    const cfg = configObjetivo || deseosSheetConfig;
    if (!cfg?.spreadsheetId || deseosSheetSyncEnCursoRef.current) return null;

    let accessToken = getCachedSheetsAccessToken();
    if (!accessToken && interactivo) {
      try {
        accessToken = await getOrRequestSheetsAccessToken(false);
        setDeseosSheetNeedsAuth(false);
      } catch (authErr) {
        const code = authErr?.code || "";
        if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
          setDeseosSheetError("No se pudo autorizar el acceso a Google Sheets. Intenta nuevamente.");
        }
        return null;
      }
    }

    deseosSheetSyncEnCursoRef.current = true;
    deseosUltimoCheckRef.current = Date.now();
    setDeseosSheetSyncing(true);
    if (!silencioso) setDeseosSheetError(null);

    try {
      let resultado;
      if (accessToken) {
        try {
          resultado = await fetchDeseosFromGoogleSheet({
            spreadsheetId: cfg.spreadsheetId,
            gid: cfg.gid,
            accessToken,
          });
        } catch (oauthErr) {
          if (oauthErr?.code === "SHEETS_AUTH_EXPIRED" || oauthErr?.code === "SHEETS_AUTH_REQUIRED") {
            clearCachedSheetsAccessToken();
            resultado = await fetchDeseosPublicoCSV({
              spreadsheetId: cfg.spreadsheetId,
              gid: cfg.gid,
            });
          } else {
            throw oauthErr;
          }
        }
      } else {
        resultado = await fetchDeseosPublicoCSV({
          spreadsheetId: cfg.spreadsheetId,
          gid: cfg.gid,
        });
      }

      const items = resultado?.items || [];
      if (items.length === 0) {
        if (!silencioso) {
          setDeseosSheetError("La hoja se leyó correctamente, pero no se encontraron productos válidos.");
        }
        return { actualizados: 0, nuevos: 0, total: 0 };
      }

      const { actualizados, nuevos } = await sincronizarItemsListaDeseos({
        parsed: items,
        listaActual: listaDeseosRef.current || [],
        soloSiCambio: true,
        updateDeseoFn: updateDeseo,
        importarDeseosBatchFn: importarDeseosBatch,
      });

      const nuevaConfig = {
        ...cfg,
        titulo: resultado.titulo || cfg.titulo || "Lista de deseos",
        hoja: resultado.hoja || cfg.hoja || "",
        lastSyncAt: new Date().toISOString(),
        totalFilas: items.length,
        autoSyncAlAbrir: true,
      };
      guardarConfigSheetDeseos(nuevaConfig);
      setDeseosSheetConfig(nuevaConfig);
      saveListaDeseosSheetConfig(nuevaConfig).catch(() => {});
      setDeseosSheetNeedsAuth(false);
      setDeseosSheetError(null);

      if (nuevos > 0 || actualizados > 0) {
        const partes = [];
        if (nuevos > 0) partes.push(`${nuevos} nuevo(s)`);
        if (actualizados > 0) partes.push(`${actualizados} actualizado(s)`);
        setDeseosToast({
          titulo: "Lista de deseos actualizada",
          cuerpo: `Se detectaron ${partes.join(" y ")} desde Google Sheets.`,
          needsAuth: false,
          timestamp: Date.now(),
        });
      } else if (!silencioso) {
        setDeseosToast({
          titulo: "Lista de deseos al día",
          cuerpo: `Se verificaron ${items.length} productos en Google Sheets sin cambios.`,
          needsAuth: false,
          timestamp: Date.now(),
        });
      }

      return { actualizados, nuevos, total: items.length };
    } catch (err) {
      if (err?.code === "SHEET_PRIVATE" || err?.code === "SHEETS_AUTH_EXPIRED" || err?.code === "SHEETS_AUTH_REQUIRED") {
        setDeseosSheetNeedsAuth(true);
        if (!silencioso) {
          setDeseosSheetError("Tu hoja de Google Sheets es privada. Pulsa «Reconectar y sincronizar» para leer los cambios.");
        } else if (!deseosAvisoPrivadoMostradoRef.current) {
          deseosAvisoPrivadoMostradoRef.current = true;
          setDeseosToast({
            titulo: "Actualizar lista de deseos",
            cuerpo: "Tu Google Sheet requiere autorización para revisar si agregaste nuevos productos.",
            needsAuth: true,
            timestamp: Date.now(),
          });
        }
      } else if (!silencioso) {
        setDeseosSheetError(err?.message || "No se pudo sincronizar con Google Sheets.");
      }
      return null;
    } finally {
      deseosSheetSyncEnCursoRef.current = false;
      setDeseosSheetSyncing(false);
    }
  };

  const guardarConfigDeseosSheet = async (nuevaConfig) => {
    guardarConfigSheetDeseos(nuevaConfig);
    setDeseosSheetConfig(nuevaConfig);
    try {
      await saveListaDeseosSheetConfig(nuevaConfig);
    } catch {}
  };

  const desconectarDeseosSheet = async () => {
    guardarConfigSheetDeseos(null);
    setDeseosSheetConfig(null);
    setDeseosSheetError(null);
    setDeseosSheetNeedsAuth(false);
    setDeseosToast(null);
    try {
      await saveListaDeseosSheetConfig(null);
    } catch {}
  };

  useEffect(() => {
    if (!deseosToast || deseosToast.needsAuth) return;
    const t = setTimeout(() => setDeseosToast(null), 9000);
    return () => clearTimeout(t);
  }, [deseosToast]);

  // Ejecutar al abrir la app, al volver a la pestaña (>60s) y cada 5 min en primer plano
  useEffect(() => {
    if (!authorized || !listaDeseosLoaded || !deseosSheetConfigLoaded || !deseosSheetConfig?.spreadsheetId) return;
    if (deseosSheetConfig.autoSyncAlAbrir === false) return;

    const verificar = (forzar = false) => {
      if (deseosSheetSyncEnCursoRef.current) return;
      if (!forzar && Date.now() - deseosUltimoCheckRef.current < 60000) return;
      ejecutarSincronizacionDeseosSheet({
        configObjetivo: deseosSheetConfig,
        interactivo: false,
        silencioso: true,
      });
    };

    verificar(true);
    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") verificar(true);
    }, 5 * 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") verificar(false);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [authorized, listaDeseosLoaded, deseosSheetConfigLoaded, deseosSheetConfig?.spreadsheetId, deseosSheetConfig?.gid, deseosSheetConfig?.autoSyncAlAbrir]);

  // Importación única del archivo adjunto más reciente (Lista_Deseos_c54966c9, incluye producto #5 TRAVELISIMO)
  useEffect(() => {
    if (!authorized || !listaDeseosLoaded) return;
    let yaAplicado = false;
    try {
      yaAplicado = localStorage.getItem(STORAGE_KEY_DESEOS_SYNC_V2) === "1";
    } catch {}
    if (yaAplicado) return;
    try {
      localStorage.setItem(STORAGE_KEY_DESEOS_SYNC_V2, "1");
    } catch {}

    const actuales = listaDeseosRef.current || [];
    const faltantes = DESEOS_INICIALES.filter((item) => {
      const idNorm = String(item.idOriginal || "").trim();
      const nombreNorm = String(item.producto || "").trim().toLowerCase();
      return !actuales.some(
        (d) =>
          (idNorm && String(d.idOriginal || "").trim() === idNorm) ||
          (nombreNorm && String(d.producto || "").trim().toLowerCase() === nombreNorm)
      );
    });
    if (faltantes.length === 0) return;

    importarDeseosBatch(faltantes)
      .then(() => {
        setDeseosToast({
          titulo: "Lista de deseos actualizada",
          cuerpo: `Se agregó ${faltantes.length} producto nuevo desde tu archivo (${faltantes[0].producto.slice(0, 42)}…).`,
          needsAuth: false,
          timestamp: Date.now(),
        });
      })
      .catch(() => {
        try {
          localStorage.removeItem(STORAGE_KEY_DESEOS_SYNC_V2);
        } catch {}
      });
  }, [authorized, listaDeseosLoaded]);

  // Envío automático 1 DÍA ANTES de cada día de cobro configurado (config/diasCobro)
  // con todo lo presupuestado para esa quincena hacia iventuramena@gmail.com.
  useEffect(() => {
    if (!authorized || !esPropietario || loading || reportesQuincenaConfig === undefined) return;
    if (reportesQuincenaConfig?.activoDiasCobro === false) return;

    const verificarYEnviarPresupuestoPrevio = async () => {
      if (envioPresupuestoEnCursoRef.current) return;
      const evalPrevio = evaluarEnvioUnDiaAntes(diasCobro);
      if (!evalPrevio.esDiaPrevioACobro || !evalPrevio.periodoObjetivo) return;

      const periodoObj = evalPrevio.periodoObjetivo;
      const pKey = `${periodoObj.year}-${periodoObj.month}-${periodoObj.quincena}`;
      const envioKey = `${evalPrevio.fechaCobro}_${pKey}`;

      if (reportesQuincenaConfig?.ultimoEnvioPorFecha?.[envioKey]) return;
      try {
        if (localStorage.getItem(`sf-presup-mail-${envioKey}`) === "1") return;
      } catch {}

      envioPresupuestoEnCursoRef.current = true;
      try {
        const [presupuestoObjetivo, checklistObj] = await Promise.all([
          periodoObj.year === presupuestoYear && presupuestoAnual
            ? Promise.resolve(presupuestoAnual)
            : getPresupuestoAnualOnce(periodoObj.year),
          checklistTodos?.[pKey]
            ? Promise.resolve(checklistTodos[pKey])
            : getChecklistPeriodoOnce(pKey),
        ]);

        const detalle = construirPresupuestoDetalladoQuincena({
          periodo: periodoObj,
          presupuesto: presupuestoObjetivo,
          categoriasGasto,
          prestamos,
          tarjetas,
          contratos,
          movimientos,
          eventos,
          checklist: checklistObj,
          diasCobro: evalPrevio.diasCobro,
          tipoCambio,
        });

        const destino = (reportesQuincenaConfig?.email || "iventuramena@gmail.com").trim();
        const subject = construirAsuntoPresupuestoQuincena({
          periodo: periodoObj,
          total: detalle.totales.total,
          itemsCount: detalle.items.length,
          fechaCobro: evalPrevio.fechaCobro,
          diasCobro: evalPrevio.diasCobro,
        });
        const html = generarHtmlDashboardEmail({
          periodo: periodoObj,
          items: detalle.items,
          totales: detalle.totales,
          resumenPorMetodo: detalle.resumenPorMetodo,
          diasCobro: evalPrevio.diasCobro,
          userEmail: destino,
          fechaCobro: evalPrevio.fechaCobro,
        });

        const resQueue = await encolarCorreoPresupuestoQuincena({
          envioKey,
          to: destino,
          subject,
          html,
          periodo: periodoObj,
          fechaCobro: evalPrevio.fechaCobro,
          total: detalle.totales.total,
          pendiente: detalle.totales.pendiente,
          itemsCount: detalle.items.length,
          origen: "app-auto",
        });

        if (!resQueue?.skipped) {
          fetch("/api/notificaciones/enviar-reporte", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              to: destino,
              subject,
              htmlBody: html,
              periodo: pKey,
            }),
          }).catch(() => {});
        }

        try {
          localStorage.setItem(`sf-presup-mail-${envioKey}`, "1");
        } catch {}
      } catch (err) {
        console.warn("No se pudo despachar el correo automático de presupuesto quincenal:", err);
      } finally {
        envioPresupuestoEnCursoRef.current = false;
      }
    };

    verificarYEnviarPresupuestoPrevio();
    const timer = setInterval(verificarYEnviarPresupuestoPrevio, 60 * 60 * 1000);
    return () => clearInterval(timer);
  }, [
    authorized,
    esPropietario,
    loading,
    reportesQuincenaConfig,
    diasCobro,
    presupuestoYear,
    presupuestoAnual,
    categoriasGasto,
    prestamos,
    tarjetas,
    contratos,
    movimientos,
    eventos,
    checklistTodos,
    tipoCambio,
  ]);

  // Mantiene sincronizada la suscripción Web Push y los recordatorios diarios del usuario
  useEffect(() => {
    if (!authorized || loading || typeof Notification === "undefined" || Notification.permission !== "granted") {
      return;
    }
    let cancelado = false;
    const timer = setTimeout(async () => {
      try {
        await reasegurarSuscripcionPush();
        if (cancelado) return;
        await sincronizarRecordatoriosPush({
          config: pushNotifConfig || { activo: true, hora: "09:00", pagos: true, supermercado: true },
          eventos,
          tarjetas,
          prestamos,
          membresias,
          contratos,
          seguros,
          diasCobro,
          ingresosReportados,
          efectivo: evaluarEfectivoQuincena({
            diasCobro,
            presupuesto: presupuestoAnual,
            presupuestoYear,
            checklistTodos,
            categoriasGasto,
            prestamos,
            tarjetas,
            contratos,
            eventos,
            movimientos,
            renovaciones,
            seguros,
          }),
        });
      } catch {}
    }, 1500);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [authorized, loading, pushNotifConfig, eventos, tarjetas, prestamos, membresias, contratos, seguros, diasCobro, ingresosReportados, presupuestoAnual, presupuestoYear, checklistTodos, categoriasGasto, movimientos, renovaciones]);

  // Deep link desde notificación push de Sofía (?reportarIngreso=1)
  useEffect(() => {
    if (!authorized || loading || typeof window === "undefined") return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("reportarIngreso") === "1") {
        setShowModalReportarIngresoDeepLink(true);
        params.delete("reportarIngreso");
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash || ""}`;
        window.history.replaceState({}, "", nextUrl);
      }
    } catch {}
  }, [authorized, loading]);

  // Al abrir la app, revisa si la quincena que acaba de cerrar cumplió el
  // presupuesto (sin excederse), y en ese caso otorga puntos. Protegido
  // contra doble-evaluación desde db.js, así que es seguro que corra en cada
  // sesión sin duplicar puntos.
  const cumplimientoEvaluado = useRef(false);
  useEffect(() => {
    if (!authorized || cumplimientoEvaluado.current) return;
    if (!presupuestoAnual || categoriasGasto.length === 0) return;

    const periodoCerrado = periodoAdyacenteConfigurado(periodoActualConfigurado(diasCobro), diasCobro, -1);
    if (periodoCerrado.year !== presupuestoYear) return; // datos de otro año no disponibles aquí

    cumplimientoEvaluado.current = true;
    const resumen = calcularResumenQuincena({
      year: periodoCerrado.year,
      month: periodoCerrado.month,
      quincena: periodoCerrado.quincena,
      presupuesto: presupuestoAnual,
      categoriasGasto,
      prestamos,
      movimientos,
      diasCobro,
      eventos,
    });
    evaluarCumplimientoQuincena(periodoKey(periodoCerrado), resumen.presupuestado, resumen.gastado).catch((err) =>
      console.error("No se pudo evaluar el cumplimiento de la quincena:", err)
    );
    evaluarExcedenteQuincena(periodoKey(periodoCerrado), resumen.presupuestado, resumen.gastado).catch((err) =>
      console.error("No se pudo evaluar el excedente de la quincena:", err)
    );
  }, [authorized, presupuestoAnual, categoriasGasto, prestamos, movimientos, presupuestoYear, diasCobro]);

  // Al abrir la app, revisa si algún hábito activo rompió una racha de al
  // menos 3 periodos (día/semana/mes según su frecuencia) — si es así,
  // aplica la penalización de puntos una sola vez por hueco.
  const habitosPenalizacionEvaluada = useRef(false);
  useEffect(() => {
    if (!authorized || habitosPenalizacionEvaluada.current) return;
    if (!habitos || habitos.length === 0) return;
    habitosPenalizacionEvaluada.current = true;

    const registrosPorHabito = {};
    for (const r of habitosRegistro || []) {
      if (!registrosPorHabito[r.habitoId]) registrosPorHabito[r.habitoId] = [];
      registrosPorHabito[r.habitoId].push(r.fecha);
    }

    for (const h of habitos) {
      if (h.activo === false) continue;
      const periodos = registrosPorHabito[h.id] || [];
      const resultado = detectarRachaRota(periodos, h.frecuencia || "Diario");
      if (!resultado) continue;
      evaluarPenalizacionHabito(h.id, resultado.periodoFaltante, resultado.rachaPrevia, h.nombre).catch((err) =>
        console.error(`No se pudo evaluar la penalización del hábito ${h.nombre}:`, err)
      );
    }
  }, [authorized, habitos, habitosRegistro]);

  // Al abrir la app, si todavía no hay un versículo asignado para hoy, elige
  // uno al azar y lo guarda — protegido contra generar dos distintos el
  // mismo día (un documento por fecha).
  const versiculoEvaluado = useRef(false);
  useEffect(() => {
    if (!authorized || versiculoEvaluado.current) return;
    versiculoEvaluado.current = true;
    evaluarVersiculoDiario(fechaHoyStr(), obtenerVersiculoDelDia).catch((err) =>
      console.error("No se pudo evaluar el versículo diario:", err)
    );
  }, [authorized]);

  const arregloPuntosAplicado = useRef(false);
  useEffect(() => {
    if (!authorized || arregloPuntosAplicado.current) return;
    arregloPuntosAplicado.current = true;
    recalcularPuntosTotal_fix20260905().catch((err) =>
      console.error("No se pudo recalcular el total de puntos:", err)
    );
  }, [authorized]);

  const verificacionPrestamosAplicada = useRef(false);
  useEffect(() => {
    if (!authorized || verificacionPrestamosAplicada.current) return;
    verificacionPrestamosAplicada.current = true;
    verificarEstadoTodosPrestamos().catch((err) =>
      console.error("No se pudo verificar el estado de los préstamos:", err)
    );
  }, [authorized]);

  // Registra la posición del último clic/toque para que las monedas salgan desde allí
  useEffect(() => {
    const guardarCoordenadas = (e) => {
      if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
        window.__ultimoClickPuntosX = e.clientX;
        window.__ultimoClickPuntosY = e.clientY;
      }
    };
    window.addEventListener("pointerdown", guardarCoordenadas, { passive: true });
    return () => window.removeEventListener("pointerdown", guardarCoordenadas);
  }, []);

  // Cuando aparece un cofre nuevo sin ver (premio por cancelar una deuda),
  // muestra la animación de apertura — solo uno a la vez, aunque haya
  // varios pendientes.
  useEffect(() => {
    if (cofreParaMostrar) return;
    const sinVer = (cofresGanados || []).find((c) => !c.visto && !cofresCerradosLocalmente.current.has(c.id));
    if (sinVer) {
      setCofreParaMostrar(sinVer);
      reproducirSonidoCofre();
    }
  }, [cofresGanados, cofreParaMostrar]);

  // Referencia usada por la suscripción a puntos (más abajo) para comparar
  // cada valor nuevo contra el anterior REAL de Firestore, y así lanzar
  // monedas solo en aumentos genuinos durante la sesión — nunca en la carga
  // inicial de la app, que es cuando ocurría el falso positivo antes.


  // Al abrir la app, revisa si alguna categoría con tope configurado se
  // excedió en la quincena que acaba de cerrar, y si es así, ajusta
  // automáticamente el presupuesto de la quincena actual (la "próxima" desde
  // el punto de vista de la que cerró) hasta el tope definido.
  const topesAjusteEvaluado = useRef(false);
  useEffect(() => {
    if (!authorized || topesAjusteEvaluado.current) return;
    if (!presupuestoAnual || categoriasGasto.length === 0) return;
    if (Object.keys(topesAjuste).length === 0) return;

    const periodoCerrado = periodoAdyacenteConfigurado(periodoActualConfigurado(diasCobro), diasCobro, -1);
    if (periodoCerrado.year !== presupuestoYear) return;

    topesAjusteEvaluado.current = true;

    const { fechaInicio, fechaFin } = rangoFechasQuincena(periodoCerrado.year, periodoCerrado.month, periodoCerrado.quincena, diasCobro);
    const gastoPorCategoria = {};
    for (const m of movimientos) {
      if (m.type !== "Gasto") continue;
      if (!m.date || m.date < fechaInicio || m.date > fechaFin) continue;
      gastoPorCategoria[m.category] = (gastoPorCategoria[m.category] || 0) + (Number(m.amount) || 0);
    }
    const presupuestoPorCategoria = {};
    for (const c of categoriasGasto) {
      const val = presupuestoAnual?.[c.nombre]?.[String(periodoCerrado.month)]?.[periodoCerrado.quincena];
      if (typeof val === "number") presupuestoPorCategoria[c.nombre] = val;
    }

    evaluarAjustesPresupuesto(
      periodoKey(periodoCerrado),
      gastoPorCategoria,
      presupuestoPorCategoria,
      topesAjuste,
      periodoActualConfigurado(diasCobro),
      categoriasGasto
    ).catch((err) =>
      console.error("No se pudieron evaluar los ajustes automáticos de presupuesto:", err)
    );
  }, [authorized, presupuestoAnual, categoriasGasto, movimientos, presupuestoYear, topesAjuste, diasCobro]);

  // Revisa productos de inventario con pedido automático activo (ej. medicamentos/pastillas)
  // que hayan alcanzado su umbral de agotamiento (o <= 5 unidades) y solicita la orden
  // automáticamente a Farmacia Los Hidalgos, notificando de inmediato al usuario.
  useEffect(() => {
    if (!authorized || !esPropietario || !products || products.length === 0) return;
    evaluarPedidosAutomaticos(
      products,
      entidades,
      registrarDisparoPedidoAutomatico,
      registrarPedidoFarmacia
    ).catch((err) => console.error("No se pudieron evaluar los pedidos automáticos de farmacia:", err));
  }, [authorized, esPropietario, products, entidades]);

  // Al abrir la app, revisa cada tarjeta activa con TAE configurada: si su
  // ciclo de corte más reciente ya venció el plazo de gracia sin saldarse,
  // aplica automáticamente el interés (y la mora, si está configurada) al
  // saldo actual. Protegido contra doble-aplicación desde db.js (un ciclo
  // solo se evalúa una vez).
  const interesTarjetasEvaluado = useRef(false);
  useEffect(() => {
    if (!authorized || interesTarjetasEvaluado.current) return;
    if (!tarjetas || tarjetas.length === 0) return;
    interesTarjetasEvaluado.current = true;

    const hoy = new Date();
    for (const t of tarjetas) {
      if (t.estado !== "Activa" || (t.tipoTarjeta || "Crédito") !== "Crédito") continue;
      // El balance registrado ya trae los cargos del banco: no se le suma interés estimado.
      if (balanceRegistradoValido(t, "RD")) continue;
      const ciclo = cicloVencidoParaTarjeta(t, hoy);
      if (!ciclo) continue;
      evaluarInteresYMoraTarjeta(t.id, ciclo.cicloKey, Number(t.saldoActual) || 0, t.tasaTAE, t.montoMora).catch((err) =>
        console.error(`No se pudo evaluar interés/mora de la tarjeta ${t.id}:`, err)
      );
    }
  }, [authorized, tarjetas]);

  // Si un balance registrado cambió fuera de la app (conector o correo), lo
  // refleja en Balances Banco Popular. No escribe nada cuando ya coincide.
  const saldosReflejados = useRef({});
  useEffect(() => {
    if (!authorized || loading) return;
    for (const t of tarjetas) {
      if (!balanceRegistradoValido(t, "RD") && !balanceRegistradoValido(t, "USD")) continue;
      const firma = `${t.saldoActual}|${t.saldoActualUSD}`;
      if (saldosReflejados.current[t.id] === firma) continue;
      saldosReflejados.current[t.id] = firma;
      syncTarjetaToBankBalances(t).catch((err) =>
        console.warn("No se pudo reflejar el balance en Balances Banco Popular:", err)
      );
    }
  }, [authorized, loading, tarjetas]);

  // Sincronización automática (una sola vez por versión de resumen) de productos Banco Popular
  const tarjeta6011Sincronizada = useRef(false);
  useEffect(() => {
    if (!authorized || !esPropietario || tarjeta6011Sincronizada.current) return;
    tarjeta6011Sincronizada.current = true;
    Promise.allSettled([
      sincronizarResumenProductosBancoPopular().then(() => sincronizarTarjeta6011Dic2026()),
      sincronizarPrestamoBHDAbogados20261211(),
      sincronizarPrestamoPT12_20261211(),
      sincronizarPrestamoVana_20261214(),
    ]).then((results) => {
      for (const r of results) {
        if (r.status === "rejected") {
          console.error("No se pudieron sincronizar balances de productos:", r.reason);
        }
      }
    });
  }, [authorized, esPropietario]);

  useEffect(() => {
    if (!authorized) return;
    setPresupuestoAnual(null);
    const unsub = watchPresupuestoAnual(
      presupuestoYear,
      setPresupuestoAnual,
      (err) => setError(err.message || String(err))
    );
    return () => unsub();
  }, [authorized, presupuestoYear, duoSyncVersion, authUser?.uid]);

  if (businessAuth?.token && businessAuth?.session) {
    return (
      <PanelNegocio
        token={businessAuth.token}
        session={businessAuth.session}
        theme={theme}
        onSelectTheme={seleccionarModo}
        onLogout={() => setBusinessAuth(null)}
      />
    );
  }

  if (negocioAutenticadoId && authUser) {
    return (
      <PanelNegocio
        negocioId={negocioAutenticadoId}
        authUser={authUser}
        session={{
          negocioId: negocioAutenticadoId,
          usuario: "elnido",
          negocioNombre: NEGOCIOS_PERFILES[negocioAutenticadoId]?.nombre || "El Nido",
        }}
        theme={theme}
        onSelectTheme={seleccionarModo}
        onLogout={() => signOut(auth)}
      />
    );
  }

  if (authUser === undefined) {
    return <SplashScreen caption="Iniciando Smart Finance…" />;
  }

  if (authUser === null) {
    return (
      <LoginScreen
        theme={theme}
        onSelectTheme={seleccionarModo}
        onBusinessLogin={(payload) => setBusinessAuth(payload)}
      />
    );
  }

  if (!authorized) {
    return <AccessDeniedScreen user={authUser} />;
  }

  if (loading) {
    return <SplashScreen caption="Sincronizando espacio privado…" />;
  }

  if (error) {
    return (
      <FirebaseErrorScreen
        error={error}
        user={authUser}
        onRetry={() => {
          setError(null);
          setLoading(true);
          setDuoSyncVersion((v) => v + 1);
        }}
        onContinue={() => {
          setError(null);
          setLoading(false);
        }}
        onSignOut={() => signOut(auth)}
      />
    );
  }

  return (
    <div className={`despensa-shell${sidebarVisible ? "" : " despensa-shell--sidebar-hidden"}`}>
      {sidebarVisible && <Sidebar
        tab={tab}
        setTab={seleccionarTab}
        listCount={(ordenesCompra.find((o) => o.estado === "Borrador")?.items || []).length}
        prestamosActivosCount={prestamos.filter((p) => p.estado === "Activo" && !esMicrocreditoPrestamo(p)).length}
        theme={theme}
        onToggleTheme={toggleTheme}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={toggleSidebar}
        isOwner={esPropietario}
      />}
      <BottomNav
        tab={tab}
        setTab={seleccionarTab}
        isOwner={esPropietario}
        categoriasGasto={categoriasGasto}
        ingresosPuntuales={ingresosPuntuales}
        ingresosReportados={ingresosReportados}
        ajustesPresupuesto={ajustesPresupuesto}
        sugerenciasInversion={sugerenciasInversion}
        diasCobro={diasCobro}
        habitosPenalizaciones={habitosPenalizaciones}
        versiculoHoy={versiculoHoy}
        habitos={habitos}
        habitosRegistro={habitosRegistro}
        prestamos={prestamos}
        tarjetas={tarjetas}
        membresias={membresias}
        contratos={contratos}
        movimientos={movimientos}
        products={products}
        entidades={entidades}
        fuentesIngreso={fuentesIngreso}
        eventos={eventos}
        presupuesto={presupuestoAnual}
        presupuestoYear={presupuestoYear}
        seguros={seguros}
        cuentas={cuentas}
        puntos={puntos}
        puntosHistorial={puntosHistorial}
        checklistTodos={checklistTodos}
        saludControles={saludControles}
        renovaciones={renovaciones}
        tipoCambio={tipoCambio}
        liquidezTarjetaConfig={liquidezTarjetaConfig}
        planCombustible={planCombustible}
        programasLealtad={programasLealtad}
      />
      <PullToRefresh disabled={tab === "wallet"} />
      <main ref={mainRef} className="despensa-main">
        <div className={`despensa-header${mobileHeaderScrolled ? " despensa-header--scrolled" : ""}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10, flexWrap: "nowrap", gap: 8, minWidth: 0 }}>
          <div className={`despensa-header-left${searchOpen ? " despensa-header-left--search-open" : ""}`} style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1, overflow: "hidden" }}>
            <button
              onClick={() => setShowMobileMenu(true)}
              className="despensa-hamburger"
              title="Más opciones"
            >
              <Menu size={22} />
            </button>
            {tab === "inicio" ? (
              <h1 style={{ margin: 0, display: "flex", alignItems: "center", minWidth: 0, overflow: "hidden" }}>
                <SmartFinanceWordmark onClick={scrollToTop} />
              </h1>
            ) : (
              <h1 className="despensa-tab-font" style={{ fontSize: "clamp(15px, 4.2vw, 22px)", fontWeight: 700, margin: 0, letterSpacing: "-0.01em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {tab === "perfil-agente"
                  ? INFLUENCERS_PERFILES[perfilAgenteId]?.nombre ||
                    EMPLEADOS_AGENTES[perfilAgenteId]?.nombreCorto ||
                    TITLES[tab]
                  : tab === "perfil-negocio"
                    ? NEGOCIOS_PERFILES[perfilNegocioId]?.nombre || TITLES[tab]
                    : TITLES[tab]}
              </h1>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2, flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "nowrap", flexShrink: 0 }}>
              <button
                type="button"
                className="despensa-sidebar-visibility-toggle despensa-desktop-only"
                onClick={() => setSidebarVisible((visible) => !visible)}
                title={sidebarVisible ? "Ocultar menú lateral" : "Mostrar menú lateral"}
                aria-label={sidebarVisible ? "Ocultar menú lateral" : "Mostrar menú lateral"}
                aria-pressed={sidebarVisible}
              >
                {sidebarVisible ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
              </button>
              {esPropietario && tab === "catalogo" && (
                <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                  {products.length} producto{products.length !== 1 ? "s" : ""} en catálogo
                </span>
              )}
              {tab === "entidades" && (
                <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                  {entidades.length} entidad{entidades.length !== 1 ? "es" : ""} registrada{entidades.length !== 1 ? "s" : ""}
                </span>
              )}
              {tab === "contactos" && (
                <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                  {contactos.length} contacto{contactos.length !== 1 ? "s" : ""}
                </span>
              )}
              <GlobalSearch
                products={products}
                entidades={entidades}
                contactos={contactos}
                prestamos={prestamos}
                tarjetas={tarjetas}
                membresias={membresias}
                contratos={contratos}
                cuentas={cuentas}
                activos={activos}
                seguros={seguros}
                eventos={eventos}
                ordenesCompra={ordenesCompra}
                metasAhorro={metasAhorro}
                fuentesIngreso={fuentesIngreso}
                saludMedicos={saludMedicos}
                saludControles={saludControles}
                saludIndicadores={saludIndicadores}
                userProfile={authUser}
                onNavigate={handleSearchNavigate}
                onOpenBusinessProfile={abrirPerfilNegocio}
                onOpenAgentProfile={abrirPerfilAgente}
                onOpenChange={setSearchOpen}
                isOwner={esPropietario}
              />
              <div className="despensa-desktop-only">
                <NotificationBell
                  prestamos={prestamos}
                  tarjetas={tarjetas}
                  membresias={membresias}
                  contratos={contratos}
                  movimientos={movimientos}
                  products={products}
                  entidades={entidades}
                  fuentesIngreso={fuentesIngreso}
                  eventos={eventos}
                  presupuesto={presupuestoAnual}
                  presupuestoYear={presupuestoYear}
                  seguros={seguros}
                  onNavigate={handleNavigate}
                  categoriasGasto={categoriasGasto}
                  ingresosPuntuales={ingresosPuntuales}
                  ingresosReportados={ingresosReportados}
                  ajustesPresupuesto={ajustesPresupuesto}
                  sugerenciasInversion={sugerenciasInversion}
                  diasCobro={diasCobro}
                  habitosPenalizaciones={habitosPenalizaciones}
                  versiculoHoy={versiculoHoy}
                  habitos={habitos}
                  habitosRegistro={habitosRegistro}
                  estrategiaDeudas={estrategiaDeudas}
                  tipoCambio={tipoCambio}
                  isOwner={esPropietario}
                  checklistTodos={checklistTodos}
                  saludControles={saludControles}
                  comprasProrateadas={comprasProrateadas}
                  renovaciones={renovaciones}
                  liquidezTarjetaConfig={liquidezTarjetaConfig}
                  planCombustible={planCombustible}
                />
              </div>
              <AccountMenu
                user={authUser}
                isOwner={esPropietario}
                onSignOut={() => signOut(auth)}
                onOpenSettings={() => setTab("configuracion")}
                onOpenProfile={() => seleccionarTab("perfil")}
                isProfileActive={tab === "perfil"}
                synced={synced}
                ahorroActivo={!!ahorroAutoConfig?.activo}
                estrategiaDeudas={estrategiaDeudas}
                theme={theme}
                onSelectTheme={seleccionarModo}
                planActual={planActual}
              />
            </div>
            <span className="despensa-mono despensa-desktop-only" style={{ fontSize: 11, color: "var(--ink-soft)" }}>
              {fechaHoy}
            </span>
          </div>
        </div>

        <ErrorBoundary key={tab} onGoHome={() => setTab("inicio")}>
        <div key={tab} className="tab-content-enter">
        {!esPropietario && ADMIN_ONLY_TABS.has(tab) && (
          <div style={{ textAlign: "center", padding: "4rem 1.5rem" }}>
            <div style={{ fontSize: 44, marginBottom: 14 }}>🔒</div>
            <h2 className="despensa-tab-font" style={{ fontSize: 20, fontWeight: 700, margin: "0 0 8px", color: "var(--ink)" }}>
              Sección exclusiva para el Administrador
            </h2>
            <p style={{ fontSize: 13.5, color: "var(--ink-soft)", maxWidth: 440, margin: "0 auto 20px", lineHeight: 1.5 }}>
              Las compras y temas de despensa están reservados únicamente para la cuenta de administración.
            </p>
            <button
              onClick={() => setTab("inicio")}
              style={{
                padding: "9px 20px",
                borderRadius: 8,
                background: "var(--sage)",
                color: "#fff",
                border: "none",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Volver al Inicio
            </button>
          </div>
        )}
        {tab === "inicio" && (
          <Inicio
            prestamos={prestamos}
            tarjetas={tarjetas}
            fuentesIngreso={fuentesIngreso}
            movimientos={movimientos}
            cuentas={cuentas}
            presupuesto={presupuestoAnual}
            presupuestoYear={presupuestoYear}
            categoriasGasto={categoriasGasto}
            contratos={contratos}
            eventos={eventos}
            checklistTodos={checklistTodos}
            estrategiaDeudas={estrategiaDeudas}
            tipoCambio={tipoCambio}
            diasCobro={diasCobro}
            products={products}
            metasAhorro={metasAhorro}
            activos={activos}
            seguros={seguros}
            renovaciones={renovaciones}
            mantenimientos={mantenimientos}
            habitos={habitos}
            habitosRegistro={habitosRegistro}
            datosCorporales={datosCorporales}
            saludControles={saludControles}
            saludIndicadores={saludIndicadores}
            saludMedicos={saludMedicos}
            entidades={entidades}
            membresias={membresias}
            programasLealtad={programasLealtad}
            planCombustible={planCombustible}
            onNavigate={(targetTab, opts) => {
              if (targetTab === "agentes" && opts?.agenteId) {
                setAgenteChatInicial(opts.agenteId);
                setTab("agentes");
                scrollToTop();
                return;
              }
              if (targetTab === "prestamos" && opts?.soloCuotasEndeudamiento) {
                setPrestamosFiltroEndeudamiento(true);
                setHighlightId(null);
                setTab("prestamos");
                scrollToTop();
                return;
              }
              setPrestamosFiltroEndeudamiento(false);
              setTab(targetTab);
              scrollToTop();
            }}
            onOpenAgentProfile={abrirPerfilAgente}
            onOpenBusinessProfile={abrirPerfilNegocio}
            isOwner={esPropietario}
          />
        )}
        {tab === "blog" && (
          <FeedAgentes
            isOwner={esPropietario}
            onNavigate={(targetTab, opts) => {
              if (targetTab === "agentes" && opts?.agenteId) {
                setAgenteChatInicial(opts.agenteId);
                setTab("agentes");
                scrollToTop();
                return;
              }
              if (targetTab === "prestamos" && opts?.soloCuotasEndeudamiento) {
                setPrestamosFiltroEndeudamiento(true);
                setHighlightId(null);
                setTab("prestamos");
                scrollToTop();
                return;
              }
              setPrestamosFiltroEndeudamiento(false);
              setTab(targetTab);
              scrollToTop();
            }}
            onOpenAgentProfile={abrirPerfilAgente}
            onOpenBusinessProfile={abrirPerfilNegocio}
          />
        )}
        {tab === "perfil-negocio" && (
          <PerfilNegocio
            key={`${perfilNegocioId}-${perfilNegocioOpts.nonce}`}
            negocioId={perfilNegocioId}
            tabInicial={perfilNegocioOpts.tabInicial}
            abrirReservaInicial={perfilNegocioOpts.abrirReserva}
            presupuestoAnual={presupuestoAnual}
            presupuestoYear={presupuestoYear}
            categoriasGasto={categoriasGasto}
            diasCobro={diasCobro}
            onBack={() => {
              seleccionarTab(perfilNegocioReturnTab || "inicio");
            }}
            onNavigate={(targetTab) => {
              seleccionarTab(targetTab);
            }}
          />
        )}
        {tab === "perfil-agente" && (
          <PerfilAgente
            agenteId={perfilAgenteId}
            prestamos={prestamos}
            tarjetas={tarjetas}
            fuentesIngreso={fuentesIngreso}
            movimientos={movimientos}
            cuentas={cuentas}
            presupuesto={presupuestoAnual}
            contratos={contratos}
            eventos={eventos}
            checklistTodos={checklistTodos}
            diasCobro={diasCobro}
            products={products}
            metasAhorro={metasAhorro}
            habitos={habitos}
            habitosRegistro={habitosRegistro}
            saludControles={saludControles}
            tipoCambio={tipoCambio}
            isOwner={esPropietario}
            onBack={() => {
              seleccionarTab(perfilAgenteReturnTab || "inicio");
            }}
            onSelectAgent={(nextAgentId) => {
              setPerfilAgenteId(nextAgentId);
              scrollToTop();
            }}
            onNavigate={(targetTab, opts) => {
              if (targetTab === "agentes" && opts?.agenteId) {
                setAgenteChatInicial(opts.agenteId);
                setTab("agentes");
                scrollToTop();
                return;
              }
              if (targetTab === "prestamos" && opts?.soloCuotasEndeudamiento) {
                setPrestamosFiltroEndeudamiento(true);
                setHighlightId(null);
                setTab("prestamos");
                scrollToTop();
                return;
              }
              seleccionarTab(targetTab);
            }}
          />
        )}
        {tab === "notificaciones" && (
          <NotificacionesPage
            prestamos={prestamos}
            tarjetas={tarjetas}
            membresias={membresias}
            contratos={contratos}
            movimientos={movimientos}
            products={products}
            entidades={entidades}
            fuentesIngreso={fuentesIngreso}
            eventos={eventos}
            presupuesto={presupuestoAnual}
            presupuestoYear={presupuestoYear}
            seguros={seguros}
            onNavigate={handleNavigate}
            categoriasGasto={categoriasGasto}
            ingresosPuntuales={ingresosPuntuales}
            ingresosReportados={ingresosReportados}
            ajustesPresupuesto={ajustesPresupuesto}
            sugerenciasInversion={sugerenciasInversion}
            diasCobro={diasCobro}
            habitosPenalizaciones={habitosPenalizaciones}
            versiculoHoy={versiculoHoy}
            habitos={habitos}
            habitosRegistro={habitosRegistro}
            estrategiaDeudas={estrategiaDeudas}
            tipoCambio={tipoCambio}
            isOwner={esPropietario}
            checklistTodos={checklistTodos}
            saludControles={saludControles}
            comprasProrateadas={comprasProrateadas}
            renovaciones={renovaciones}
            liquidezTarjetaConfig={liquidezTarjetaConfig}
            planCombustible={planCombustible}
            onOpenAgentProfile={abrirPerfilAgente}
          />
        )}
        {tab === "lista-deseos" && (
          <ListaDeseos
            deseos={listaDeseos}
            deseosLoaded={listaDeseosLoaded}
            puntos={puntos}
            categoriasGasto={categoriasGasto}
            categoriasPuntos={categoriasPuntos}
            fuentesIngreso={fuentesIngreso}
            topesAjuste={topesAjuste}
            diasCobro={diasCobro}
            tipoCambio={tipoCambio}
            sheetConfigProp={deseosSheetConfig}
            sheetSyncingProp={deseosSheetSyncing}
            sheetNeedsAuthProp={deseosSheetNeedsAuth}
            sheetErrorProp={deseosSheetError}
            onSyncSheet={ejecutarSincronizacionDeseosSheet}
            onSaveSheetConfig={guardarConfigDeseosSheet}
            onDisconnectSheet={desconectarDeseosSheet}
            onClearSheetError={() => setDeseosSheetError(null)}
          />
        )}
        {tab === "lista-regalos" && (
          <ListaRegalos
            regalos={listaRegalos}
            contactos={contactos}
            categoriasGasto={categoriasGasto}
            diasCobro={diasCobro}
            tipoCambio={tipoCambio}
            cuentas={cuentas}
            onNavigate={handleNavigate}
          />
        )}
        {tab === "puntos" && (
          <Puntos
            puntos={puntos}
            puntosHistorial={puntosHistorial}
            categoriasGasto={categoriasGasto}
            checklistTodos={checklistTodos}
            categoriasPuntos={categoriasPuntos}
            fuentesIngreso={fuentesIngreso}
            topesAjuste={topesAjuste}
            recompensas={recompensas}
            entidades={entidades}
            onNavigate={seleccionarTab}
          />
        )}
        {tab === "agentes" && (
          <AgentesEspecializados
            user={authUser}
            isOwner={esPropietario}
            products={products}
            ordenesCompra={ordenesCompra}
            historialCompras={historialCompras}
            movimientos={movimientos}
            presupuestoAnual={presupuestoAnual}
            presupuestoYear={presupuestoYear}
            listaDeseos={listaDeseos}
            entidades={entidades}
            eventos={eventos}
            diasCobro={diasCobro}
            fuentesIngreso={fuentesIngreso}
            ingresosPuntuales={ingresosPuntuales}
            ingresosReportados={ingresosReportados}
            prestamos={prestamos}
            tarjetas={tarjetas}
            membresias={membresias}
            contratos={contratos}
            seguros={seguros}
            saludControles={saludControles}
            renovaciones={renovaciones}
            activos={activos}
            onNavigate={seleccionarTab}
            onOpenOrdenChecklist={(ordenId) => {
              setAutoOpenOrdenId(ordenId);
              seleccionarTab("ordenes-compra");
            }}
            initialAgentId={agenteChatInicial}
            onOpenAgentProfile={abrirPerfilAgente}
          />
        )}
        {tab === "fondos-sostenibles" && <FondosSostenibles categoriasGasto={categoriasGasto} presupuesto={presupuestoAnual} />}
        {tab === "salud" && (
          <Salud
            saludMedicos={saludMedicos}
            saludControles={saludControles}
            saludIndicadores={saludIndicadores}
            datosCorporales={datosCorporales}
            seguros={seguros}
            categoriasGasto={categoriasGasto}
            cuentas={cuentas}
            movimientos={movimientos}
            prestamos={prestamos}
            onNavigate={seleccionarTab}
          />
        )}
        {tab === "habitos" && <HabitTracker habitos={habitos} habitosRegistro={habitosRegistro} datosCorporales={datosCorporales} products={products} historialCompras={historialCompras} onNavigate={seleccionarTab} />}
        {tab === "wallet" && <Wallet tarjetas={tarjetas} membresias={membresias} seguros={seguros} entidades={entidades} onNavigate={setTab} />}
        {tab === "lealtad" && (
          <ProgramasLealtad
            programasLealtad={programasLealtad}
            entidades={entidades}
            tarjetas={tarjetas}
            membresias={membresias}
            tipoCambio={tipoCambio}
          />
        )}

        {esPropietario && tab === "compras" && (
          <Compras
            products={products}
            ordenesCompra={ordenesCompra}
            historialCompras={historialCompras}
            onNavigate={setTab}
            onOpenOrdenChecklist={(ordenId, opts) => {
              setAutoOpenOrdenId(opts?.iniciarPago ? { id: ordenId, iniciarPago: true } : ordenId);
              setTab("ordenes-compra");
            }}
            entidades={entidades}
            categoriasGasto={categoriasGasto}
            comprasProrateadas={comprasProrateadas}
            focusProductId={focusProductId}
            onClearFocus={() => setFocusProductId(null)}
            eventos={eventos}
            reportesSupermercado={reportesSupermercado}
            diasCobro={diasCobro}
            tiposEntidad={tiposEntidad}
          />
        )}
        {tab === "dinero-cuentas" && (
          <Finanzas cuentas={cuentas} metasAhorro={metasAhorro} fuentesIngreso={fuentesIngreso} movimientos={movimientos} prestamos={prestamos} onNavigate={setTab} />
        )}
        {esPropietario && tab === "catalogo" && (
          <Catalogo
            products={products}
            entidades={entidades}
            historialCompras={historialCompras}
            ordenesCompra={ordenesCompra}
            onNavigate={setTab}
            categoriasGasto={categoriasGasto}
            comprasProrateadas={comprasProrateadas}
            focusProductId={focusProductId}
            onClearFocus={() => setFocusProductId(null)}
          />
        )}
        {tab === "entidades" && <Entidades entidades={entidades} tiposPersonalizados={tiposEntidad} />}
        {tab === "contactos" && <Contactos contactos={contactos} />}
        {tab === "movimientos" && (
          <Movimientos
            movimientos={movimientos}
            entidades={entidades}
            prestamos={prestamos}
            cuentas={cuentas}
            tarjetas={tarjetas}
            membresias={membresias}
            fuentesIngreso={fuentesIngreso}
            categoriasGasto={categoriasGasto}
            contratos={contratos}
            presupuesto={presupuestoAnual}
            presupuestoYear={presupuestoYear}
            diasCobro={diasCobro}
            puntos={puntos}
            puntosHistorial={puntosHistorial}
            applePayPendientes={applePayPendientes}
            onConfirmApplePayItem={handleConfirmApplePayItem}
            onDismissApplePayItem={handleDismissApplePayItem}
            onOpenApplePayConfig={() => setTab("configuracion")}
            planCombustible={planCombustible}
            ingresosPuntuales={ingresosPuntuales}
            ingresosReportados={ingresosReportados}
            eventos={eventos}
            renovaciones={renovaciones}
            checklistTodos={checklistTodos}
            tipoCambio={tipoCambio}
            liquidezTarjetaConfig={liquidezTarjetaConfig}
            programasLealtad={programasLealtad}
          />
        )}
        {tab === "prestamos" && (
          <Prestamos
            prestamos={prestamos}
            entidades={entidades}
            movimientos={movimientos}
            activos={activos}
            cuentas={cuentas}
            asignacionesExtraordinarias={asignacionesExtraordinarias}
            focusPrestamoId={highlightId}
            soloCuotasEndeudamiento={prestamosFiltroEndeudamiento}
            onClearFiltroEndeudamiento={() => setPrestamosFiltroEndeudamiento(false)}
          />
        )}
        {tab === "cuentas" && <Cuentas cuentas={cuentas} entidades={entidades} movimientos={movimientos} prestamos={prestamos} />}
        {tab === "tarjetas" && (
          <Tarjetas
            tarjetas={tarjetas}
            entidades={entidades}
            movimientos={movimientos}
            categoriasGasto={categoriasGasto}
            asignacionesExtraordinarias={asignacionesExtraordinarias}
            focusTarjetaId={highlightId}
            fuentesIngreso={fuentesIngreso}
            ingresosPuntuales={ingresosPuntuales}
            ingresosReportados={ingresosReportados}
            vacaciones={vacaciones}
            presupuesto={presupuestoAnual}
            presupuestoYear={presupuestoYear}
            prestamos={prestamos}
            contratos={contratos}
            eventos={eventos}
            metasAhorro={metasAhorro}
            renovaciones={renovaciones}
            diezmoConfig={diezmoConfig}
            cuentas={cuentas}
            ordenesCompra={ordenesCompra}
            products={products}
            checklistTodos={checklistTodos}
            diasCobro={diasCobro}
            tipoCambio={tipoCambio}
            liquidezTarjetaConfig={liquidezTarjetaConfig}
            onNavigate={seleccionarTab}
          />
        )}
        {tab === "membresias" && <Membresias membresias={membresias} entidades={entidades} movimientos={movimientos} />}
        {tab === "contratos" && (
          <Contratos
            contratos={contratos}
            entidades={entidades}
            movimientos={movimientos}
            tarjetas={tarjetas}
            diasCobro={diasCobro}
            seguros={seguros}
          />
        )}
        {tab === "ingresos" && (
          <FuentesIngreso
            fuentes={fuentesIngreso}
            entidades={entidades}
            movimientos={movimientos}
            ingresosPuntuales={ingresosPuntuales}
            diasCobro={diasCobro}
            vacaciones={vacaciones}
          />
        )}
        {tab === "presupuesto-categoria-gasto" && (
          <CategoriaGasto
            movimientos={movimientos}
            categoriasPersonalizadas={categoriasGasto}
            tarjetas={tarjetas}
            cuentas={cuentas}
            entidades={entidades}
            contratos={contratos}
            seguros={seguros}
            diasCobro={diasCobro}
          />
        )}
        {(tab === "presupuesto-mensual" || tab === "presupuesto-metodologia" || tab === "presupuesto") && (
          <PresupuestoAnual
            checklistTodos={checklistTodos}
            presupuesto={presupuestoAnual}
            categoriasPersonalizadas={categoriasGasto}
            year={presupuestoYear}
            onChangeYear={setPresupuestoYear}
            renovaciones={renovaciones}
            seguros={seguros}
            prestamos={prestamos}
            metasAhorro={metasAhorro}
            fuentesIngreso={fuentesIngreso}
            ingresosPuntuales={ingresosPuntuales}
            ingresosReportados={ingresosReportados}
            asignacionesExtraordinarias={asignacionesExtraordinarias}
            cuentas={cuentas}
            movimientos={movimientos}
            eventos={eventos}
            ordenesCompra={ordenesCompra}
            products={products}
            vacaciones={vacaciones}
            diezmoConfig={diezmoConfig}
            tarjetas={tarjetas}
            tipoCambio={tipoCambio}
            ahorroConfig={ahorroAutoConfig}
            diasCobro={diasCobro}
            puntosHistorial={puntosHistorial}
            entidades={entidades}
            contratos={contratos}
            planActual={planActual}
            duoInfo={duoInfo}
            isOwner={esPropietario}
            user={authUser}
            abrirModalMetodologia={tab === "presupuesto-metodologia"}
            onCloseModalMetodologia={() => {
              if (tab === "presupuesto-metodologia") setTab("presupuesto-mensual");
            }}
            onOpenChecklist={(periodoObjetivo) => handleNavigate("checklist-pagos", periodoObjetivo)}
            onOpenOrden={(ordenId) => {
              if (ordenId) setAutoOpenOrdenId(ordenId);
              setTab("ordenes-compra");
            }}
          />
        )}
        {tab === "inversion" && <Inversion cuentas={cuentas} movimientos={movimientos} />}
        {tab === "estrategia-deudas" && (
          <EstrategiaDeudas
            prestamos={prestamos}
            tarjetas={tarjetas}
            movimientos={movimientos}
            estrategiaDeudas={estrategiaDeudas}
            tipoCambio={tipoCambio}
            fuentesIngreso={fuentesIngreso}
            ingresosPuntuales={ingresosPuntuales}
            vacaciones={vacaciones}
            asignacionesExtraordinarias={asignacionesExtraordinarias}
            categoriasGasto={categoriasGasto}
            presupuesto={presupuestoAnual}
            presupuestoYear={presupuestoYear}
            contratos={contratos}
            eventos={eventos}
            diasCobro={diasCobro}
            cuentas={cuentas}
            entidades={entidades}
            onOpenDeuda={handleSearchNavigate}
          />
        )}
        {tab === "checklist-pagos" && (
          <ChecklistPagos
            categoriasGasto={categoriasGasto}
            presupuesto={presupuestoAnual}
            prestamos={prestamos}
            tarjetas={tarjetas}
            presupuestoYear={presupuestoYear}
            periodoInicial={checklistPeriodoInicial}
            onConsumePeriodoInicial={() => setChecklistPeriodoInicial(null)}
            fuentesIngreso={fuentesIngreso}
            ingresosPuntuales={ingresosPuntuales}
            vacaciones={vacaciones}
            metasAhorro={metasAhorro}
            renovaciones={renovaciones}
            seguros={seguros}
            diezmoConfig={diezmoConfig}
            ahorroConfig={ahorroAutoConfig}
            asignacionesExtraordinarias={asignacionesExtraordinarias}
            diasCobro={diasCobro}
            movimientos={movimientos}
            estrategiaDeudas={estrategiaDeudas}
            tipoCambio={tipoCambio}
            onOpenPrestamo={(prestamoId) => handleSearchNavigate("prestamos", prestamoId)}
            onNavigate={setTab}
            userEmail={authUser?.email || ""}
            entidades={entidades}
            cuentas={cuentas}
            contratos={contratos}
            eventos={eventos}
            ordenesCompra={ordenesCompra}
            products={products}
            ingresosReportados={ingresosReportados}
            onOpenOrden={(ordenId) => {
              if (ordenId) setAutoOpenOrdenId(ordenId);
              setTab("ordenes-compra");
            }}
          />
        )}
        {(tab === "vacaciones" || tab === "vuelos") && (
          <Vacaciones
            vacaciones={vacaciones}
            fuentesIngreso={fuentesIngreso}
            categoriasGasto={categoriasGasto}
            tabInicial={tab === "vuelos" ? "vuelos" : "vacaciones"}
          />
        )}
        {tab === "calendario" && (
          <Calendario
            eventos={eventos}
            entidades={entidades}
            categoriasGasto={categoriasGasto}
            vacaciones={vacaciones}
            tarjetas={tarjetas}
            membresias={membresias}
            habitos={habitos}
            habitosRegistro={habitosRegistro}
            activos={activos}
            diasCobro={diasCobro}
            fuentesIngreso={fuentesIngreso}
            ingresosPuntuales={ingresosPuntuales}
            asignacionesExtraordinarias={asignacionesExtraordinarias}
            presupuestoAnual={presupuestoAnual}
            presupuestoYear={presupuestoYear}
            cuentas={cuentas}
            movimientos={movimientos}
            prestamos={prestamos}
            ordenesCompra={ordenesCompra}
            onOpenChecklist={(periodoObjetivo) => handleNavigate("checklist-pagos", periodoObjetivo)}
            onOpenOrden={(ordenId) => {
              if (ordenId) setAutoOpenOrdenId(ordenId);
              setTab("ordenes-compra");
            }}
          />
        )}
        {tab === "combustible" && (
          <div style={{ maxWidth: 920, margin: "0 auto", paddingBottom: 24 }}>
            <PlanCombustibleCard
              planCombustible={planCombustible}
              tarjetas={tarjetas}
              movimientos={movimientos}
              diasCobro={diasCobro}
              categoriasGasto={categoriasGasto}
            />
          </div>
        )}
        {tab === "activos" && (
          <Activos
            activos={activos}
            mantenimientos={mantenimientos}
            seguros={seguros}
            renovaciones={renovaciones}
            onNavigate={setTab}
          />
        )}
        {tab === "ahorro" && (
          <Ahorro metas={metasAhorro} cuentas={cuentas} movimientos={movimientos} fuentesIngreso={fuentesIngreso} activos={activos} onNavigate={setTab} />
        )}
        {tab === "seguros" && (
          <Seguros
            seguros={seguros}
            entidades={entidades}
            activos={activos}
            tarjetas={tarjetas}
            categoriasGasto={categoriasGasto}
            diasCobro={diasCobro}
            contratos={contratos}
            movimientos={movimientos}
          />
        )}
        {tab === "renovaciones" && (
          <Renovaciones renovaciones={renovaciones} entidades={entidades} activos={activos} categoriasGasto={categoriasGasto} />
        )}
        {esPropietario && tab === "ordenes-compra" && (
          <OrdenesCompra
            ordenes={ordenesCompra}
            products={products}
            entidades={entidades}
            categoriasGasto={categoriasGasto}
            cuentas={cuentas}
            movimientos={movimientos}
            prestamos={prestamos}
            autoOpenOrdenId={autoOpenOrdenId}
            onAutoOpenDone={() => setAutoOpenOrdenId(null)}
            onEscanearFactura={(orden) => {
              setOrdenParaFacturaId(orden?.id || null);
              setTab("escanear-factura");
            }}
          />
        )}
        {tab === "configuracion" && (
          <Configuracion
            theme={theme}
            onToggleTheme={toggleTheme}
            onSelectTheme={seleccionarModo}
            user={authUser}
            onSignOut={() => signOut(auth)}
            categoriasGasto={categoriasGasto}
            planActual={planActual}
            isOwner={esPropietario}
            entidades={entidades}
            prestamos={prestamos}
            tarjetas={tarjetas}
            membresias={membresias}
            contratos={contratos}
            seguros={seguros}
            activos={activos}
            eventos={eventos}
            movimientos={movimientos}
            fuentesIngreso={fuentesIngreso}
            presupuesto={presupuestoAnual}
            presupuestoYear={presupuestoYear}
            tipoCambio={tipoCambio}
            planCombustible={planCombustible}
            ingresosPuntuales={ingresosPuntuales}
            ingresosReportados={ingresosReportados}
            vacaciones={vacaciones}
            metasAhorro={metasAhorro}
            renovaciones={renovaciones}
            cuentas={cuentas}
            ordenesCompra={ordenesCompra}
            products={products}
            checklistTodos={checklistTodos}
            onNavigate={setTab}
            onSyncApplePay={sincronizarApplePayShortcut}
          />
        )}
        {tab === "perfil" && (
          <MiPerfil
            user={authUser}
            isOwner={esPropietario}
            onSignOut={() => signOut(auth)}
            onNavigate={(targetTab, opts) => {
              if (targetTab === "prestamos" && opts?.soloCuotasEndeudamiento) {
                setPrestamosFiltroEndeudamiento(true);
                setHighlightId(null);
                setTab("prestamos");
                scrollToTop();
                return;
              }
              seleccionarTab(targetTab);
            }}
            synced={synced}
            ahorroActivo={!!ahorroAutoConfig?.activo}
            estrategiaDeudas={estrategiaDeudas}
            theme={theme}
            onSelectTheme={seleccionarModo}
            planActual={planActual}
            puntos={puntos}
            prestamos={prestamos}
            tarjetas={tarjetas}
            fuentesIngreso={fuentesIngreso}
            movimientos={movimientos}
            cuentas={cuentas}
            presupuesto={presupuestoAnual}
            tipoCambio={tipoCambio}
          />
        )}
        {esPropietario && tab === "escanear-factura" && (
          <EscanearFactura
            products={products}
            ordenesCompra={ordenesCompra}
            cuentas={cuentas}
            movimientos={movimientos}
            prestamos={prestamos}
            tarjetas={tarjetas}
            categoriasGasto={categoriasGasto}
            puntos={puntos}
            puntosHistorial={puntosHistorial}
            diasCobro={diasCobro}
            preselectedOrdenId={ordenParaFacturaId}
            onPreselectedOrdenUsed={() => setOrdenParaFacturaId(null)}
            onNavigate={setTab}
          />
        )}
        </div>
        </ErrorBoundary>
      </main>
      {deseosToast && (
        <div
          role="status"
          style={{
            position: "fixed",
            bottom: 78,
            left: 16,
            zIndex: 260,
            maxWidth: 330,
            background: "var(--card)",
            border: "1.5px solid var(--sage)",
            borderRadius: 12,
            padding: "10px 12px",
            boxShadow: "0 10px 26px rgba(0,0,0,0.18)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--sage)" }}>
              {deseosToast.titulo}
            </span>
            <button
              type="button"
              onClick={() => setDeseosToast(null)}
              aria-label="Cerrar aviso"
              style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 2 }}
            >
              <X size={14} />
            </button>
          </div>
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", lineHeight: 1.35, marginBottom: 7 }}>
            {deseosToast.cuerpo}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {deseosToast.needsAuth ? (
              <button
                type="button"
                onClick={async () => {
                  setDeseosToast(null);
                  const res = await ejecutarSincronizacionDeseosSheet({ interactivo: true, silencioso: false });
                  if (res && (res.nuevos > 0 || res.actualizados > 0)) {
                    seleccionarTab("lista-deseos");
                  }
                }}
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  padding: "4px 10px",
                  borderRadius: 6,
                  background: "var(--sage)",
                  color: "#fff",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Actualizar ahora
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDeseosToast(null);
                  seleccionarTab("lista-deseos");
                }}
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  padding: "4px 10px",
                  borderRadius: 6,
                  background: "var(--sage)",
                  color: "#fff",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Ver lista de deseos
              </button>
            )}
          </div>
        </div>
      )}
      <ConfirmDialogHost />
      {showMobileMenu && <MobileMenu tab={tab} setTab={seleccionarTab} onClose={() => setShowMobileMenu(false)} onSignOut={() => signOut(auth)} isOwner={esPropietario} />}
      {showVersiculoModal && versiculoHoy && (
        <div
          onClick={() => setShowVersiculoModal(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "var(--card)",
              border: "1px solid var(--line)",
              borderRadius: 16,
              padding: "32px 26px",
              maxWidth: 420,
              width: "100%",
              textAlign: "center",
              boxShadow: "0 12px 40px rgba(0,0,0,0.4)",
            }}
          >
            <div style={{ fontSize: 26, marginBottom: 14 }}>📖</div>
            <div style={{ fontSize: 16, lineHeight: 1.6, color: "var(--ink)", marginBottom: 16, fontStyle: "italic" }}>
              "{versiculoHoy.texto}"
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--sage)", marginBottom: 22 }}>
              {versiculoHoy.referencia}
            </div>
            <button
              onClick={() => setShowVersiculoModal(false)}
              style={{
                padding: "9px 22px",
                fontSize: 13,
                fontWeight: 600,
                background: "var(--sage)",
                color: "#fff",
                border: "none",
                borderRadius: 8,
                cursor: "pointer",
              }}
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {showConsejoModal && (
        <div
          onClick={() => setShowConsejoModal(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "var(--card)",
              border: "1px solid var(--line)",
              borderRadius: 16,
              padding: "32px 26px",
              maxWidth: 420,
              width: "100%",
              textAlign: "center",
              boxShadow: "0 12px 40px rgba(0,0,0,0.4)",
            }}
          >
            <div style={{ fontSize: 26, marginBottom: 14 }}>💡</div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--sage)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 12 }}>
              Consejo financiero de hoy
            </div>
            <div style={{ fontSize: 16, lineHeight: 1.6, color: "var(--ink)", marginBottom: 10, fontStyle: "italic" }}>
              "{obtenerConsejoDelDia(new Date()).texto}"
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 22 }}>
              — {obtenerConsejoDelDia(new Date()).autor}
            </div>
            <button
              onClick={() => setShowConsejoModal(false)}
              style={{
                padding: "9px 22px",
                fontSize: 13,
                fontWeight: 600,
                background: "var(--sage)",
                color: "#fff",
                border: "none",
                borderRadius: 8,
                cursor: "pointer",
              }}
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
      {cofreParaMostrar && (
        <div
          onClick={() => {
            cofresCerradosLocalmente.current.add(cofreParaMostrar.id);
            marcarCofreVisto(cofreParaMostrar.id).catch(() => {});
            setCofreParaMostrar(null);
          }}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.7)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="despensa-cofre-pop"
            style={{
              background: "var(--card)",
              border: "1px solid var(--line)",
              borderRadius: 16,
              padding: "32px 26px",
              maxWidth: 380,
              width: "100%",
              textAlign: "center",
              boxShadow: "0 12px 48px rgba(0,0,0,0.5)",
            }}
          >
            <div style={{ fontSize: 46, marginBottom: 6 }}>🎁</div>
            <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>¡Felicidades!</div>
            <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 10 }}>{cofreParaMostrar.contexto}</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--sage)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4 }}>
              ¡Cofre de recompensa!
            </div>

            {cofreParaMostrar.premio === "puntosExtra" && (
              <>
                <div style={{ fontSize: 30 }}>🪙</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: "var(--sage)", margin: "8px 0" }}>
                  +{cofreParaMostrar.detalle?.monto} puntos
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>Bono sorpresa, aparte del bono normal.</div>
              </>
            )}
            {cofreParaMostrar.premio === "multiplicador" && (
              <>
                <div style={{ fontSize: 30 }}>⚡</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: "var(--amber)", margin: "8px 0" }}>
                  Multiplicador x{cofreParaMostrar.detalle?.factor}
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>Todos los puntos que ganes en las próximas 48 horas se duplican.</div>
              </>
            )}
            {cofreParaMostrar.premio === "protectorRacha" && (
              <>
                <div style={{ fontSize: 30 }}>🛡️</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: "var(--sage)", margin: "8px 0" }}>Protector de racha</div>
                <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                  La próxima vez que se te vaya a romper una racha de hábito, se protege automáticamente.
                </div>
              </>
            )}
            {cofreParaMostrar.premio === "insignia" && (
              <>
                <div style={{ fontSize: 30 }}>🏅</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: "var(--sage)", margin: "8px 0" }}>
                  {cofreParaMostrar.detalle?.insignia}
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>Nueva insignia agregada a tu perfil.</div>
              </>
            )}

            <button
              onClick={() => {
                cofresCerradosLocalmente.current.add(cofreParaMostrar.id);
                marcarCofreVisto(cofreParaMostrar.id).catch(() => {});
                setCofreParaMostrar(null);
              }}
              style={{
                marginTop: 22,
                padding: "9px 22px",
                fontSize: 13,
                fontWeight: 600,
                background: "var(--sage)",
                color: "#fff",
                border: "none",
                borderRadius: 8,
                cursor: "pointer",
              }}
            >
              ¡Genial!
            </button>
          </div>
        </div>
      )}

      {showModalGastosNoPresupuestados && (
        <ModalResumenGastosNoPresupuestados
          isOpen={showModalGastosNoPresupuestados}
          onClose={() => setShowModalGastosNoPresupuestados(false)}
          presupuesto={presupuestoAnual}
          movimientos={movimientos}
          categoriasGasto={categoriasGasto}
          diasCobro={diasCobro}
          presupuestoYear={presupuestoYear}
          onNavigate={handleNavigate}
        />
      )}

      {applePayAviso && (
        <div
          role="status"
          style={{
            position: "fixed",
            left: "50%",
            bottom: 84,
            transform: "translateX(-50%)",
            zIndex: 1200,
            maxWidth: "min(460px, 92vw)",
            background: "var(--ink)",
            color: "var(--paper)",
            borderRadius: 12,
            padding: "10px 14px",
            boxShadow: "0 12px 30px rgba(0,0,0,0.28)",
            display: "flex",
            alignItems: "center",
            gap: 10,
            fontSize: 12.5,
            lineHeight: 1.35,
          }}
        >
          <span style={{ flex: 1 }}>{applePayAviso}</span>
          <button
            type="button"
            onClick={() => {
              setTab("movimientos");
              setApplePayAviso(null);
            }}
            style={{
              background: "var(--sage)",
              color: "#fff",
              border: "none",
              borderRadius: 7,
              padding: "5px 10px",
              fontSize: 11.5,
              fontWeight: 700,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            Ver
          </button>
          <button
            type="button"
            onClick={() => setApplePayAviso(null)}
            aria-label="Cerrar aviso"
            style={{
              background: "transparent",
              color: "var(--paper)",
              border: "none",
              padding: 2,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {showModalReportarIngresoDeepLink && (() => {
        const periodoHoy = periodoActualConfigurado(diasCobro);
        const pKey = `${periodoHoy.year}-${periodoHoy.month}-${periodoHoy.quincena}`;
        const rango = rangoFechasQuincenaConfigurado(
          periodoHoy.year,
          periodoHoy.month,
          periodoHoy.quincena,
          diasCobro
        );
        const repExistente =
          (ingresosReportados || []).find(
            (r) =>
              r?.periodoKey === pKey ||
              r?.id === pKey ||
              (Number(r?.year) === periodoHoy.year &&
                Number(r?.month) === periodoHoy.month &&
                r?.quincena === periodoHoy.quincena)
          ) || null;
        let montoEstimado = 0;
        try {
          const resumen = calcularPresupuestoIngresosAnual({
            fuentesIngreso,
            ingresosPuntuales,
            vacaciones,
            year: periodoHoy.year,
            diasCobro,
          });
          montoEstimado =
            Number(resumen?.ingresosPorQuincena?.[`${periodoHoy.month}-${periodoHoy.quincena}`]?.total) || 0;
        } catch {}
        return (
          <ModalReportarIngresoQuincena
            isOpen={showModalReportarIngresoDeepLink}
            onClose={() => setShowModalReportarIngresoDeepLink(false)}
            periodo={periodoHoy}
            fechaCobro={rango?.fechaInicio || null}
            montoEstimado={montoEstimado}
            reporteExistente={repExistente}
          />
        );
      })()}

    </div>
  );
}

