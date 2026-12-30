import { auth } from "../firebase";
import avatarSofia from "../assets/images/sofia_soft_idle_1798203870595.webp?inline";
import avatarSofiaGesto from "../assets/images/sofia_soft_gesto_1798203872158.webp?inline";
import avatarMateo from "../assets/images/mateo_soft_idle_1798203874547.webp?inline";
import avatarMateoGesto from "../assets/images/mateo_soft_gesto_1798203875064.webp?inline";
import avatarLucas from "../assets/images/lucas_soft_idle_1798203874168.webp?inline";
import avatarLucasGesto from "../assets/images/lucas_soft_gesto_1798203878907.webp?inline";
import avatarAbogado from "../assets/images/abogado_soft_idle_1798627908737.jpg?inline";
import avatarAbogadoGesto from "../assets/images/abogado_soft_gesto_1798627909466.jpg?inline";

// Mantiene las imágenes ya decodificadas en memoria desde el arranque para
// que los avatares aparezcan al instante al abrir las notificaciones.
const AVATAR_PRECACHE_REFS = [];
if (typeof window !== "undefined" && typeof Image !== "undefined") {
  const fuentes = [
    avatarSofia,
    avatarMateo,
    avatarLucas,
    avatarAbogado,
    avatarSofiaGesto,
    avatarMateoGesto,
    avatarLucasGesto,
    avatarAbogadoGesto,
  ];
  for (const src of fuentes) {
    const img = new Image();
    img.decoding = "sync";
    img.src = src;
    if (typeof img.decode === "function") {
      img.decode().catch(() => {});
    }
    AVATAR_PRECACHE_REFS.push(img);
  }
}

function buildApiUrl(path) {
  const base = (import.meta?.env?.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
  return base ? `${base}${path}` : path;
}

export const EMPLEADOS_AGENTES = {
  "asistente-personal": {
    id: "asistente-personal",
    nombreCorto: "Sofía",
    handle: "@sofia",
    nombre: "Sofía · Asistente Personal",
    cargo: "Asistente Personal",
    rol: "Agenda, días de cobro, vencimientos y recordatorios",
    descripcion:
      "Lleva tu calendario al día, te avisa tus días de cobro, coordina citas médicas y vencimientos próximos, y agenda recordatorios en un clic.",
    frecuenciaPublicacion:
      "Publica consejos generales de organización semanal, manejo del tiempo, bienestar y micro-hábitos prácticos para tu día a día.",
    tieneChat: true,
    modulosAcceso: [
      { label: "Calendario", detalle: "Eventos y recordatorios", tab: "calendario" },
      { label: "Checklist de pagos", detalle: "Compromisos por quincena", tab: "checklist-pagos" },
      { label: "Salud y hábitos", detalle: "Seguimiento diario y rachas", tab: "habitos" },
      { label: "Salud y chequeos", detalle: "Citas y controles médicos", tab: "salud" },
      { label: "Contratos y servicios", detalle: "Fechas de corte activas", tab: "contratos" },
    ],
    avatar: avatarSofia,
    avatarGesto: avatarSofiaGesto,
    gestoPosition: "center 48%",
    iniciales: "SP",
    colorAcento: "var(--blue)",
    colorFondo: "var(--blue-bg)",
    colorAvatarBg: "#2563EB",
    soloPropietario: false,
    tareasNotificacion: [
      {
        id: "reportar-ingreso-quincena",
        titulo: "Reportar ingreso neto en días de cobro",
        descripcion:
          "En cada día de cobro te envía una notificación para registrar tu ingreso neto real y fijarlo en el presupuesto de esa quincena (bloqueado una vez reportado).",
        frecuencia: "Cada día de cobro",
        inmutable: true,
        activa: true,
      },
    ],
    misiones: [
      {
        id: "reportar-ingreso-quincena",
        titulo: "Reportar ingreso neto de la quincena",
        subtitulo: "Tarea asignada · Se fija en tu presupuesto (no editable)",
        accionDirecta: "reportar-ingreso-quincena",
        prompt:
          "Ayúdame a revisar mi ingreso neto de la quincena actual y verificar cómo queda mi presupuesto.",
      },
      {
        id: "semana",
        titulo: "Resumen de mi semana",
        subtitulo: "Fechas clave, cobros y citas próximas",
        prompt:
          "Dame el resumen ejecutivo de mi agenda para los próximos 14 días: día de cobro, eventos del calendario, vencimientos cercanos y controles de salud.",
      },
      {
        id: "cobro",
        titulo: "Preparar día de cobro",
        subtitulo: "Organiza pagos y recordatorios de tu quincena",
        prompt:
          "¿Cuándo es mi próximo día de cobro y qué compromisos o pagos debo dejar listos alrededor de esa fecha?",
      },
      {
        id: "vencimientos",
        titulo: "Revisar vencimientos pronto",
        subtitulo: "Tarjetas, préstamos, contratos y seguros",
        prompt:
          "Revisa todos mis vencimientos próximos (tarjetas, préstamos, contratos, membresías y seguros) en orden de urgencia y dime cuáles requieren atención inmediata.",
      },
      {
        id: "agendar-recordatorio",
        titulo: "Agendar recordatorio",
        subtitulo: "Crea un evento con aviso en tu calendario",
        prompt:
          "Sugiéreme y prepara un recordatorio en el calendario para revisar mi checklist de pagos un día antes de mi próximo día de cobro.",
      },
      {
        id: "salud",
        titulo: "Citas y controles de salud",
        subtitulo: "Chequeos pendientes en tu agenda",
        prompt:
          "Revisa mis controles médicos y citas pendientes de salud, y ayúdame a organizar las próximas fechas importantes.",
      },
    ],
  },
  compras: {
    id: "compras",
    nombreCorto: "Mateo",
    handle: "@mateo",
    nombre: "Mateo · Agente de Compras",
    cargo: "Agente de Compras",
    rol: "Supermercado, reposición y comparación de precios",
    descripcion:
      "Analiza tu catálogo, historial de reabastecimiento, presupuesto mensual y precios de Supermercados Bravo para armar u optimizar tus órdenes y agendar tus compras.",
    frecuenciaPublicacion:
      "Publica guías prácticas para planificar compras de supermercado, organizar la despensa y optimizar el gasto mensual del hogar.",
    tieneChat: true,
    modulosAcceso: [
      { label: "Tienda y despensa", detalle: "Reposición y stock actual", tab: "compras" },
      { label: "Catálogo de productos", detalle: "Precios y existencias", tab: "catalogo" },
      { label: "Órdenes de compra", detalle: "Pedidos activos e historial", tab: "ordenes-compra" },
      { label: "Lista de deseos", detalle: "Artículos priorizados", tab: "lista-deseos" },
    ],
    avatar: avatarMateo,
    avatarGesto: avatarMateoGesto,
    gestoPosition: "center 48%",
    iniciales: "MC",
    colorAcento: "var(--sage)",
    colorFondo: "var(--sage-bg)",
    colorAvatarBg: "#10B981",
    soloPropietario: true,
    misiones: [
      {
        id: "reposicion",
        titulo: "Armar compra de reposición",
        subtitulo: "Según tu historial y presupuesto del mes",
        prompt:
          "Revisa los productos que ya toca reabastecer según mi historial y mi presupuesto disponible de este mes. Propón los productos y cantidades exactas para agregar a mi orden activa.",
      },
      {
        id: "auditar",
        titulo: "Auditar orden activa",
        subtitulo: "Detecta sobrecostos y oportunidades de ahorro",
        prompt:
          "Audita mi orden de compra activa frente a mi presupuesto disponible y los precios actuales de Supermercados Bravo. Dime si excede el presupuesto, qué ajustar y cuánto puedo ahorrar.",
      },
      {
        id: "comparar-bravo",
        titulo: "Comparar precios con Bravo",
        subtitulo: "Contrasta tu catálogo con precios vigentes",
        prompt:
          "Compara los precios de mi orden activa y mi catálogo con el catálogo vigente de Supermercados Bravo. Muéstrame las diferencias reales y prepárame la acción para actualizar los precios que hayan cambiado.",
      },
      {
        id: "agendar",
        titulo: "Agendar próxima compra",
        subtitulo: "Elige el mejor día según tus cobros",
        prompt:
          "Según mis días de cobro, mis eventos actuales y los productos pendientes por reponer, sugiéreme la mejor fecha y hora para mi próxima compra en el supermercado y prepara la acción para agendarla en el calendario.",
      },
      {
        id: "deseos",
        titulo: "Evaluar lista de deseos",
        subtitulo: "Prioriza qué conviene comprar primero",
        prompt:
          "Revisa mi lista de deseos junto con mi presupuesto disponible de compras y recomiéndame qué artículo conviene priorizar ahora o esperar para la próxima quincena.",
      },
    ],
  },
  financiero: {
    id: "financiero",
    nombreCorto: "Lucas",
    handle: "@lucas",
    nombre: "Lucas · Consultor Financiero",
    cargo: "Consultor Financiero",
    rol: "Deudas, presupuesto, flujo de caja e inversiones",
    descripcion:
      "Evalúa tu nivel de endeudamiento, flujo de caja, presupuesto mensual, pagos a capital y oportunidades de ahorro o inversión.",
    frecuenciaPublicacion:
      "Publica consejos financieros generales sobre ahorro, fondo de emergencia, uso inteligente del crédito y hábitos de salud financiera.",
    tieneChat: false,
    modulosAcceso: [
      { label: "Indicadores en Mi perfil", detalle: "Endeudamiento, emergencia y ahorro", tab: "perfil" },
      { label: "Presupuesto mensual", detalle: "Ejecución y disponible del mes", tab: "presupuesto-mensual" },
      { label: "Movimientos", detalle: "Ingresos y gastos registrados", tab: "movimientos" },
      { label: "Préstamos y tarjetas", detalle: "Cuotas fijas y saldos activos", tab: "prestamos" },
      { label: "Ahorro y metas", detalle: "Avance hacia tus objetivos", tab: "ahorro" },
    ],
    avatar: avatarLucas,
    avatarGesto: avatarLucasGesto,
    gestoPosition: "center 52%",
    iniciales: "LF",
    colorAcento: "var(--amber)",
    colorFondo: "var(--amber-bg)",
    colorAvatarBg: "#F59E0B",
    soloPropietario: false,
    misiones: [
      {
        id: "pulso-presupuesto",
        titulo: "Control del presupuesto mensual",
        subtitulo: "Vigila el porcentaje ejecutado y el rubro con mayor peso",
        tab: "presupuesto-mensual",
      },
      {
        id: "salud-endeudamiento",
        titulo: "Salud de endeudamiento",
        subtitulo: "Compara tus cuotas mensuales frente a tu ingreso neto",
        tab: "perfil",
      },
      {
        id: "estrategia-deudas",
        titulo: "Estrategia para salir de deudas",
        subtitulo: "Prioriza abonos a capital y optimiza tus pagos",
        tab: "estrategia-deudas",
      },
      {
        id: "avance-metas",
        titulo: "Seguimiento de metas de ahorro",
        subtitulo: "Mide cuánto te falta para alcanzar tus objetivos activos",
        tab: "ahorro",
      },
    ],
  },
  abogado: {
    id: "abogado",
    nombreCorto: "Lic. Ricardo",
    handle: "@licricardo",
    nombre: "Lic. Ricardo · Abogado Personal (RD)",
    cargo: "Abogado IA · República Dominicana",
    rol: "Ley 63-17, DGII, contratos, Pro Consumidor y derechos en RD",
    descripcion:
      "Funge como tu asistente legal personal en la app bajo la legislación de la República Dominicana. Te orienta sobre Ley 63-17 (tránsito y marbete), DGII, ProUsuario, Pro Consumidor (Ley 358-05), Código de Trabajo y contratos, te envía alertas legales personales y publica cápsulas legales diarias en el Feed. Su orientación es informativa y no sustituye a un abogado colegiado.",
    frecuenciaPublicacion:
      "Publica todos los días en el Feed una cápsula práctica de leyes de República Dominicana y te envía notificaciones personales sobre plazos legales, renovaciones y contratos.",
    tieneChat: true,
    modulosAcceso: [
      { label: "Renovaciones y trámites", detalle: "Marbete, licencias y fechas límite", tab: "renovaciones" },
      { label: "Contratos y servicios", detalle: "Plazos y cláusulas activas", tab: "contratos" },
      { label: "Seguros y pólizas", detalle: "Coberturas y vencimientos", tab: "seguros" },
      { label: "Checklist de pagos", detalle: "Pagos con entidades oficiales", tab: "checklist-pagos" },
      { label: "Calendario", detalle: "Recordatorios legales programados", tab: "calendario" },
    ],
    avatar: avatarAbogado,
    avatarGesto: avatarAbogadoGesto,
    gestoPosition: "center 48%",
    iniciales: "LR",
    colorAcento: "#7C3AED",
    colorFondo: "rgba(124, 58, 237, 0.12)",
    colorAvatarBg: "#5B21B6",
    soloPropietario: false,
    tareasNotificacion: [
      {
        id: "alertas-renovaciones-legales",
        titulo: "Alertas de renovaciones y plazos (Ley 63-17 / DGII)",
        descripcion:
          "Te avisa de forma personal cuando se acerca la fecha límite de tu marbete, licencia, póliza o trámites registrados para evitar recargos y multas.",
        frecuencia: "Según tus vencimientos",
        activa: true,
      },
      {
        id: "revision-contratos-polizas",
        titulo: "Revisión preventiva de contratos próximos a vencer",
        descripcion:
          "Te notifica con anticipación antes del vencimiento de contratos para que verifiques preavisos o renovaciones automáticas.",
        frecuencia: "Hasta 30 días antes",
        activa: true,
      },
      {
        id: "capsula-legal-diaria-rd",
        titulo: "Aviso legal dominicano del día",
        descripcion:
          "Te envía una cápsula diaria breve con derechos y obligaciones clave en República Dominicana con acceso directo al chat legal.",
        frecuencia: "Todos los días",
        activa: true,
      },
    ],
    misiones: [
      {
        id: "ley-63-17-marbete",
        titulo: "Ley 63-17 y Marbete (DGII)",
        subtitulo: "Plazos, pago en línea, recargos y multas",
        prompt:
          "Explícame mis obligaciones, plazos de pago en línea, recargos en la DGII y sanciones por circular sin marbete según la Ley 63-17 en República Dominicana, revisando mis renovaciones actuales.",
      },
      {
        id: "derechos-digesett",
        titulo: "Derechos en retén de DIGESETT",
        subtitulo: "Qué documentos portar y qué dice la Ley 63-17",
        prompt:
          "¿Cuáles son mis derechos y deberes como conductor ante un retén o fiscalización de DIGESETT según la Ley 63-17 en República Dominicana, y en qué casos pueden o no retener mi vehículo?",
      },
      {
        id: "revisar-tramites-contratos",
        titulo: "Revisar mis trámites y contratos",
        subtitulo: "Plazos legales y riesgos en tus registros",
        prompt:
          "Revisa mis renovaciones, contratos y seguros registrados en la app y dime qué fechas límite legales, preavisos o renovaciones debo atender primero en República Dominicana.",
      },
      {
        id: "reclamacion-prousuario",
        titulo: "Reclamo bancario (ProUsuario)",
        subtitulo: "Cargos no reconocidos y tarjetas en RD",
        prompt:
          "Explícame paso a paso cómo presentar una reclamación formal por un cargo no reconocido o inconveniente con tarjeta de crédito ante el banco y ProUsuario (Superintendencia de Bancos) en República Dominicana.",
      },
      {
        id: "pro-consumidor-358-05",
        titulo: "Derechos del consumidor (Ley 358-05)",
        subtitulo: "Garantías, devoluciones y facturas en RD",
        prompt:
          "¿Qué derechos me protege la Ley 358-05 de Pro Consumidor en República Dominicana ante garantías, productos defectuosos, cobros indebidos o publicidad engañosa?",
      },
      {
        id: "agendar-recordatorio-legal",
        titulo: "Agendar recordatorio legal",
        subtitulo: "Crea un aviso en tu calendario sin recargos",
        prompt:
          "Revisa mi próxima renovación o trámite legal más urgente y prepárame un recordatorio en el calendario con suficiente anticipación para pagarlo a tiempo sin recargos.",
      },
    ],
  },
};

export const AGENTES_ESPECIALIZADOS = [
  EMPLEADOS_AGENTES["asistente-personal"],
  EMPLEADOS_AGENTES.abogado,
  EMPLEADOS_AGENTES.compras,
  EMPLEADOS_AGENTES.financiero,
];

/**
 * Determina qué empleado-agente es responsable de una notificación concreta
 * para mostrar su avatar y nombre en la bandeja de notificaciones.
 */
export function obtenerAgenteDeNotificacion(notificacion) {
  if (!notificacion) return EMPLEADOS_AGENTES["asistente-personal"];
  const id = String(notificacion.id || "").toLowerCase();
  const tab = String(notificacion.tab || "").toLowerCase();
  const texto = `${notificacion.titulo || ""} ${notificacion.subtitulo || ""}`.toLowerCase();

  // 0. Abogado Personal RD (Lic. Ricardo): avisos legales, renovaciones (marbete/DGII/licencias) y revisiones legales de contratos
  if (
    notificacion.agenteId === "abogado" ||
    id.startsWith("legal-") ||
    id.startsWith("renovacion-") ||
    tab === "renovaciones"
  ) {
    return EMPLEADOS_AGENTES.abogado;
  }

  // 1. Agente de Compras (Mateo): catálogo, reabastecimiento, pedidos y compras de supermercado
  if (
    id.startsWith("prod-") ||
    tab === "catalogo" ||
    tab === "ordenes-compra" ||
    tab === "compras" ||
    (id.startsWith("evt-") && (texto.includes("supermercado") || texto.includes("compra en")))
  ) {
    return EMPLEADOS_AGENTES.compras;
  }

  // 2. Asistente Personal (Sofía): días de cobro, reporte de ingreso neto, calendario, vencimientos de fechas, citas de salud, hábitos y briefing diario
  if (
    id.startsWith("reportar-ingreso-quincena-") ||
    id.startsWith("cobro-") ||
    id.startsWith("evt-") ||
    id.startsWith("m-") ||
    id.startsWith("c-") ||
    id.startsWith("seguro-") ||
    id.startsWith("salud-control-") ||
    id.startsWith("recordatorio-habito-") ||
    id.startsWith("habito-penalizacion-") ||
    id.startsWith("versiculo-") ||
    id.startsWith("consejo-") ||
    tab === "calendario" ||
    tab === "salud" ||
    tab === "habitos" ||
    tab === "membresias" ||
    tab === "contratos" ||
    tab === "seguros"
  ) {
    return EMPLEADOS_AGENTES["asistente-personal"];
  }

  // 3. Consultor Financiero (Lucas): deudas, préstamos, tarjetas, flujo, presupuesto, inflación, inversiones
  if (
    id.startsWith("endeudamiento-") ||
    id.startsWith("flujo-negativo-") ||
    id.startsWith("p-") ||
    id.startsWith("t-") ||
    id.startsWith("presupuesto-") ||
    id.startsWith("ajuste-presupuesto-") ||
    id.startsWith("no-presupuestado-") ||
    id.startsWith("inflacion-") ||
    id.startsWith("ingreso-puntual-") ||
    id.startsWith("sugerencia-inversion-") ||
    tab === "prestamos" ||
    tab === "tarjetas" ||
    tab === "estrategia-deudas" ||
    tab === "presupuesto-mensual" ||
    tab === "movimientos" ||
    tab === "ingresos" ||
    tab === "puntos"
  ) {
    return EMPLEADOS_AGENTES.financiero;
  }

  return EMPLEADOS_AGENTES["asistente-personal"];
}

/**
 * Devuelve el ícono y color de fondo para el círculo pequeño superpuesto
 * (estilo notificación de Facebook) según la temática de cada notificación.
 */
export function obtenerBadgeDeNotificacion(notificacion) {
  if (!notificacion) return { Icon: null, bgColor: "#1877F2" };
  const id = String(notificacion.id || "").toLowerCase();
  const tab = String(notificacion.tab || "").toLowerCase();
  const Icon = notificacion.icon || null;

  // 0. Avisos legales y renovaciones (Lic. Ricardo · Abogado RD)
  if (
    notificacion.agenteId === "abogado" ||
    id.startsWith("legal-") ||
    id.startsWith("renovacion-") ||
    tab === "renovaciones"
  ) {
    return { Icon, bgColor: "#6D28D9" };
  }

  // 1. Éxito / Completado / Pedido automático solicitado
  if (notificacion.tipoNotif === "exito" || id.startsWith("prod-auto-")) {
    return { Icon, bgColor: "#16A34A" };
  }

  // 2. Salud / Controles médicos
  if (id.startsWith("salud-control-") || tab === "salud") {
    return { Icon, bgColor: "#F43F5E" };
  }

  // 3. Alertas urgentes / Flujo negativo / Presupuesto excedido / Racha rota
  if (
    notificacion.tipoNotif === "alerta" ||
    id.startsWith("flujo-negativo-") ||
    (id.startsWith("habito-penalizacion-") && !String(notificacion.titulo || "").toLowerCase().includes("protegida")) ||
    (id.startsWith("presupuesto-") && Number(notificacion.dias) < 0)
  ) {
    return { Icon, bgColor: "#E11D48" };
  }

  // 4. Farmacia / Inventario / Reposición
  if (id.startsWith("prod-") || tab === "catalogo") {
    return { Icon, bgColor: notificacion.esFarmacia ? "#0EA5E9" : "#0D9488" };
  }

  // 5. Categorías del presupuesto pendientes / Gastos no presupuestados / Servicios / Contratos
  if (
    id.startsWith("presupuesto-pendiente-") ||
    id.startsWith("c-") ||
    id.startsWith("no-presupuestado-") ||
    notificacion.noPresupuestado ||
    notificacion.esGastosNoPresupuestados ||
    tab === "contratos"
  ) {
    return { Icon, bgColor: "#EA580C" };
  }

  // 6. Membresías / Suscripciones
  if (id.startsWith("m-") || tab === "membresias") {
    return { Icon, bgColor: "#9333EA" };
  }

  // 7. Préstamos / Tarjetas / Endeudamiento
  if (
    id.startsWith("p-") ||
    id.startsWith("t-") ||
    id.startsWith("endeudamiento-") ||
    tab === "prestamos" ||
    tab === "tarjetas" ||
    tab === "estrategia-deudas"
  ) {
    return { Icon, bgColor: "#2563EB" };
  }

  // 8. Seguros / Racha protegida
  if (id.startsWith("seguro-") || id.startsWith("habito-penalizacion-") || tab === "seguros") {
    return { Icon, bgColor: "#0284C7" };
  }

  // 9. Cobro / Reporte de ingreso neto / Ingresos / Inversión / Presupuesto / Inflación
  if (
    id.startsWith("reportar-ingreso-quincena-") ||
    id.startsWith("cobro-") ||
    id.startsWith("ingreso-puntual-") ||
    id.startsWith("sugerencia-inversion-") ||
    id.startsWith("presupuesto-") ||
    id.startsWith("ajuste-presupuesto-") ||
    id.startsWith("inflacion-")
  ) {
    return { Icon, bgColor: "#059669" };
  }

  // 10. Versículo y Consejo diario
  if (id.startsWith("versiculo-")) {
    return { Icon, bgColor: "#7C3AED" };
  }
  if (id.startsWith("consejo-")) {
    return { Icon, bgColor: "#D97706" };
  }

  // 11. Calendario / Recordatorios / Hábitos (azul Facebook clásico)
  return { Icon, bgColor: "#1877F2" };
}

export const DEFAULT_PREFS_COMPRAS = {
  supermercadoPreferido: "Supermercados Bravo",
  presupuestoMaxCompra: "",
  personasHogar: "2",
  prioridad: "Equilibrio precio-calidad",
  notas: "",
};

export const DEFAULT_PREFS_ASISTENTE_PERSONAL = {
  diasAnticipacion: "2",
  horaPreferida: "09:00",
  enfoqueCobro: "Separar pagos fijos y ahorro primero",
  notas: "",
};

export const DEFAULT_PREFS_ABOGADO = {
  jurisdiccion: "República Dominicana",
  areasPrioritarias: "Tránsito (Ley 63-17), DGII, Bancos y Consumo",
  diasAnticipacionLegal: "15",
  nivelDetalle: "Práctico con base legal (artículos y leyes)",
  notas: "",
};

const PREFS_KEY_PREFIX = "smart-finance-agente-compras-prefs-v1";
const CHAT_KEY_PREFIX = "smart-finance-agente-compras-chat-v1";
const PREFS_AP_KEY_PREFIX = "smart-finance-agente-personal-prefs-v1";
const CHAT_AP_KEY_PREFIX = "smart-finance-agente-personal-chat-v1";
const PREFS_ABOGADO_KEY_PREFIX = "smart-finance-agente-abogado-prefs-v1";
const CHAT_ABOGADO_KEY_PREFIX = "smart-finance-agente-abogado-chat-v1";

export function leerPrefsAgenteCompras(uid) {
  try {
    const key = uid ? `${PREFS_KEY_PREFIX}:${uid}` : PREFS_KEY_PREFIX;
    const raw = localStorage.getItem(key);
    if (!raw) return { ...DEFAULT_PREFS_COMPRAS };
    return { ...DEFAULT_PREFS_COMPRAS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PREFS_COMPRAS };
  }
}

export function guardarPrefsAgenteCompras(uid, prefs) {
  try {
    const key = uid ? `${PREFS_KEY_PREFIX}:${uid}` : PREFS_KEY_PREFIX;
    localStorage.setItem(key, JSON.stringify({ ...DEFAULT_PREFS_COMPRAS, ...prefs }));
  } catch {}
}

export function leerHistorialAgenteCompras(uid) {
  try {
    const key = uid ? `${CHAT_KEY_PREFIX}:${uid}` : CHAT_KEY_PREFIX;
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-24) : [];
  } catch {
    return [];
  }
}

export function guardarHistorialAgenteCompras(uid, mensajes) {
  try {
    const key = uid ? `${CHAT_KEY_PREFIX}:${uid}` : CHAT_KEY_PREFIX;
    localStorage.setItem(key, JSON.stringify((mensajes || []).slice(-24)));
  } catch {}
}

export function leerPrefsAsistentePersonal(uid) {
  try {
    const key = uid ? `${PREFS_AP_KEY_PREFIX}:${uid}` : PREFS_AP_KEY_PREFIX;
    const raw = localStorage.getItem(key);
    if (!raw) return { ...DEFAULT_PREFS_ASISTENTE_PERSONAL };
    return { ...DEFAULT_PREFS_ASISTENTE_PERSONAL, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PREFS_ASISTENTE_PERSONAL };
  }
}

export function guardarPrefsAsistentePersonal(uid, prefs) {
  try {
    const key = uid ? `${PREFS_AP_KEY_PREFIX}:${uid}` : PREFS_AP_KEY_PREFIX;
    localStorage.setItem(
      key,
      JSON.stringify({ ...DEFAULT_PREFS_ASISTENTE_PERSONAL, ...prefs })
    );
  } catch {}
}

export function leerHistorialAsistentePersonal(uid) {
  try {
    const key = uid ? `${CHAT_AP_KEY_PREFIX}:${uid}` : CHAT_AP_KEY_PREFIX;
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-24) : [];
  } catch {
    return [];
  }
}

export function guardarHistorialAsistentePersonal(uid, mensajes) {
  try {
    const key = uid ? `${CHAT_AP_KEY_PREFIX}:${uid}` : CHAT_AP_KEY_PREFIX;
    localStorage.setItem(key, JSON.stringify((mensajes || []).slice(-24)));
  } catch {}
}

async function postAgenteAutenticado(path, payload) {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Inicia sesión para consultar a tus agentes.");
  }
  const token = await user.getIdToken();
  const res = await fetch(buildApiUrl(path), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!ct.includes("application/json")) {
    throw new Error(
      "Este acceso no tiene conectado el servidor de agentes. Abre la aplicación desde su enlace con servidor activo."
    );
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `No se pudo completar la consulta (HTTP ${res.status}).`);
  }
  return data;
}

export async function consultarAgenteCompras({ mensaje, historial = [], preferencias = {}, contexto = {} }) {
  return postAgenteAutenticado("/api/agentes/compras", {
    mensaje,
    historial,
    preferencias,
    contexto,
  });
}

export function leerPrefsAbogado(uid) {
  try {
    const key = uid ? `${PREFS_ABOGADO_KEY_PREFIX}:${uid}` : PREFS_ABOGADO_KEY_PREFIX;
    const raw = localStorage.getItem(key);
    if (!raw) return { ...DEFAULT_PREFS_ABOGADO };
    return { ...DEFAULT_PREFS_ABOGADO, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PREFS_ABOGADO };
  }
}

export function guardarPrefsAbogado(uid, prefs) {
  try {
    const key = uid ? `${PREFS_ABOGADO_KEY_PREFIX}:${uid}` : PREFS_ABOGADO_KEY_PREFIX;
    localStorage.setItem(
      key,
      JSON.stringify({ ...DEFAULT_PREFS_ABOGADO, ...prefs })
    );
  } catch {}
}

export function leerHistorialAbogado(uid) {
  try {
    const key = uid ? `${CHAT_ABOGADO_KEY_PREFIX}:${uid}` : CHAT_ABOGADO_KEY_PREFIX;
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-24) : [];
  } catch {
    return [];
  }
}

export function guardarHistorialAbogado(uid, mensajes) {
  try {
    const key = uid ? `${CHAT_ABOGADO_KEY_PREFIX}:${uid}` : CHAT_ABOGADO_KEY_PREFIX;
    localStorage.setItem(key, JSON.stringify((mensajes || []).slice(-24)));
  } catch {}
}

export async function consultarAsistentePersonal({ mensaje, historial = [], preferencias = {}, contexto = {} }) {
  return postAgenteAutenticado("/api/agentes/asistente-personal", {
    mensaje,
    historial,
    preferencias,
    contexto,
  });
}

export async function consultarAbogadoLegal({ mensaje, historial = [], preferencias = {}, contexto = {} }) {
  return postAgenteAutenticado("/api/agentes/abogado", {
    mensaje,
    historial,
    preferencias,
    contexto,
  });
}
