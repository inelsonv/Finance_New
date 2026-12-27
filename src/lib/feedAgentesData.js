import imgAhorro from "../assets/images/feed_lucas_ahorro_editorial_1798290068581.jpg";
import imgEmergencia from "../assets/images/feed_lucas_emergencia_editorial_1798290068579.jpg";
import imgCredito from "../assets/images/feed_lucas_credito_editorial_1798290070419.jpg";
import imgAgenda from "../assets/images/feed_sofia_agenda_editorial_1798290071119.jpg";
import imgHabitos from "../assets/images/feed_sofia_habitos_editorial_1798290071327.jpg";
import imgCompras from "../assets/images/feed_mateo_compras_editorial_1798290071078.jpg";
import { NEGOCIOS_LISTA } from "./negociosConfig";

export const FEED_DISMISSED_KEY = "smart-finance-feed-dismissed-v2";
export const FEED_SAVED_KEY = "smart-finance-feed-saved-v2";
export const FEED_LIKED_KEY = "smart-finance-feed-liked-v2";
export const FEED_MUTED_AGENTS_KEY = "smart-finance-feed-muted-agents-v1";

export function leerSetLocal(key) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

export function guardarSetLocal(key, setObj) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(setObj).slice(-120)));
  } catch {}
}

const PUBLICACIONES_GENERALES = [
  {
    id: "editorial-valeria-pagate-primero",
    influencerId: "valeria-cruz",
    tema: "Consejo financiero",
    cadencia: "Lectura de 2 min",
    prioridad: 100,
    imagen: imgAhorro,
    imagenAlt: "Cuaderno de finanzas, bolígrafo y monedas sobre escritorio iluminado",
    titulo: "Págate a ti primero: el hábito que transforma cualquier ingreso",
    cuerpo:
      "En lugar de ahorrar lo que sobra al final de la quincena, aparta un porcentaje fijo el mismo día en que recibes tu ingreso. Empezar con un 5% o 10% en una cuenta separada elimina la tentación y convierte el ahorro en una decisión automática.",
    lista: [
      { texto: "Momento ideal", detalle: "Día de cobro" },
      { texto: "Porcentaje inicial sugerido", detalle: "5% a 10%" },
      { texto: "Regla clave", detalle: "Cuenta aparte" },
    ],
    accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
  },
  {
    id: "editorial-andres-ritual-semanal",
    influencerId: "andres-morales",
    tema: "Organización personal",
    cadencia: "Lectura de 2 min",
    prioridad: 94,
    imagen: imgAgenda,
    imagenAlt: "Planificador semanal abierto con bolígrafo y taza de té junto a una ventana",
    titulo: "El ritual de 10 minutos cada domingo para empezar la semana en calma",
    cuerpo:
      "Dedicar diez minutos antes del lunes a revisar tus citas, compromisos y fechas clave reduce de inmediato la sensación de urgencia. No necesitas una agenda perfecta: basta con definir tres prioridades claras para la semana.",
    lista: [
      { texto: "Duración recomendada", detalle: "10 minutos" },
      { texto: "Prioridades clave", detalle: "Máximo 3" },
      { texto: "Mejor momento", detalle: "Domingo tarde" },
    ],
    accion: { label: "Abrir Calendario", tab: "calendario" },
  },
  {
    id: "editorial-valeria-fondo-emergencia",
    influencerId: "valeria-cruz",
    tema: "Educación financiera",
    cadencia: "Lectura de 3 min",
    prioridad: 88,
    imagen: imgEmergencia,
    imagenAlt: "Recipiente de vidrio con agua clara y piedras naturales bajo luz cálida",
    titulo: "Tu fondo de emergencia no busca alto rendimiento, sino tranquilidad",
    cuerpo:
      "Antes de asumir inversiones más arriesgadas, construir un colchón líquido que cubra entre 3 y 6 meses de gastos esenciales te protege ante imprevistos médicos o laborales sin obligarte a recurrir a deudas costosas.",
    lista: [
      { texto: "Meta saludable", detalle: "3 a 6 meses" },
      { texto: "Disponibilidad", detalle: "Liquidez inmediata" },
      { texto: "Destino exclusivo", detalle: "Imprevistos reales" },
    ],
    accion: { label: "Ver indicadores", tab: "perfil" },
  },
  {
    id: "editorial-camila-compras-inteligentes",
    influencerId: "camila-reyes",
    tema: "Consumo inteligente",
    cadencia: "Lectura de 2 min",
    prioridad: 84,
    imagen: imgCompras,
    imagenAlt: "Frascos de despensa organizados con granos, vegetales frescos y bolsa de mercado",
    titulo: "Cómo reducir hasta 20% tu compra mensual sin sacrificar calidad",
    cuerpo:
      "Ir al supermercado sin revisar primero tu despensa suele generar compras duplicadas y desperdicio. Preparar una lista cerrada por categorías y comparar siempre el precio por unidad te permite ahorrar de forma constante cada mes.",
    lista: [
      { texto: "Antes de salir", detalle: "Revisión de despensa" },
      { texto: "En el pasillo", detalle: "Precio por unidad" },
      { texto: "Regla anti-impulso", detalle: "Lista cerrada" },
    ],
    accion: { label: "Ir a Presupuesto", tab: "presupuesto-mensual" },
  },
  {
    id: "editorial-valeria-credito-a-favor",
    influencerId: "valeria-cruz",
    tema: "Crédito inteligente",
    cadencia: "Lectura de 2 min",
    prioridad: 78,
    imagen: imgCredito,
    imagenAlt: "Tarjeta minimalista oscura junto a taza de café y calendario de mesa",
    titulo: "Tres reglas simples para que tu tarjeta de crédito trabaje a tu favor",
    cuerpo:
      "Usar la tarjeta como medio de pago y nunca como una extensión del salario te permite acumular beneficios y fortalecer tu historial sin pagar intereses. El secreto está en respetar tu fecha de corte y saldar el total cada mes.",
    lista: [
      { texto: "Pago recomendado", detalle: "100% al corte" },
      { texto: "Uso saludable del límite", detalle: "Debajo del 30%" },
      { texto: "Mejor día para comprar", detalle: "Justo tras el corte" },
    ],
    accion: { label: "Abrir Wallet", tab: "wallet" },
  },
  {
    id: "editorial-andres-micro-habitos",
    influencerId: "andres-morales",
    tema: "Bienestar y hábitos",
    cadencia: "Lectura de 2 min",
    prioridad: 72,
    imagen: imgHabitos,
    imagenAlt: "Mesa de madera con vaso de agua, rama de olivo y cuaderno bajo luz de mañana",
    titulo: "Por qué los micro-hábitos de 2 minutos superan la fuerza de voluntad",
    cuerpo:
      "Cuando una meta parece demasiado exigente, es fácil postergarla. Reducir la barrera de inicio —leer una página, caminar cinco minutos o anotar un gasto al instante— mantiene viva tu constancia incluso en los días más ocupados.",
    lista: [
      { texto: "Barrera de entrada", detalle: "Menos de 2 min" },
      { texto: "Anclaje diario", detalle: "Tras una rutina fija" },
      { texto: "Regla de continuidad", detalle: "No fallar dos días" },
    ],
    accion: { label: "Ir a Hábitos", tab: "habitos" },
  },
];

/**
 * Devuelve las publicaciones editoriales generales de los creadores/influencers
 * públicos y de los negocios verificados (sin datos privados del usuario).
 */
export function generarPublicacionesAgentes({ isOwner = false } = {}) {
  const postsInfluencers = PUBLICACIONES_GENERALES.map((post) => ({
    ...post,
    autorTipo: "influencer",
    agenteId: post.influencerId,
    accion:
      post.id === "editorial-camila-compras-inteligentes" && isOwner
        ? { label: "Abrir Tienda", tab: "compras" }
        : post.accion,
  }));

  const postsNegocios = NEGOCIOS_LISTA.flatMap((negocio) =>
    (negocio.publicaciones || []).map((post) => ({
      ...post,
      autorTipo: "negocio",
      negocioId: negocio.id,
    }))
  );

  return [...postsInfluencers, ...postsNegocios].sort((a, b) => b.prioridad - a.prioridad);
}
