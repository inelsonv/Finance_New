import imgAhorro from "../assets/images/feed_lucas_ahorro_editorial_1798290068581.jpg";
import imgEmergencia from "../assets/images/feed_lucas_emergencia_editorial_1798290068579.jpg";
import imgCredito from "../assets/images/feed_lucas_credito_editorial_1798290070419.jpg";
import imgAgenda from "../assets/images/feed_sofia_agenda_editorial_1798290071119.jpg";
import imgHabitos from "../assets/images/feed_sofia_habitos_editorial_1798290071327.jpg";
import imgCompras from "../assets/images/feed_mateo_compras_editorial_1798290071078.jpg";
import imgLegal from "../assets/images/feed_abogado_legal_editorial_1798627910448.jpg";
import imgTransito from "../assets/images/feed_abogado_transito_editorial_1798627912175.jpg";
import { NEGOCIOS_LISTA } from "./negociosConfig";
import { fechaStrEnZona, sumarDiasAFechaStr } from "./quincenaConfig";

export const FEED_DISMISSED_KEY = "smart-finance-feed-dismissed-v2";
export const FEED_SAVED_KEY = "smart-finance-feed-saved-v2";
export const FEED_LIKED_KEY = "smart-finance-feed-liked-v2";
export const FEED_MUTED_AGENTS_KEY = "smart-finance-feed-muted-agents-v1";

const MESES_CORTOS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

const HORAS_PUBLICACION_DIARIA = [
  "8:00 a. m.",
  "9:30 a. m.",
  "11:00 a. m.",
  "12:30 p. m.",
];

const ORDEN_INFLUENCERS = ["valeria-cruz", "andres-morales", "camila-reyes"];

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

/**
 * Devuelve la clave de fecha local (YYYY-MM-DD) usada para las publicaciones diarias.
 */
export function obtenerFechaHoyClave(now = new Date()) {
  return fechaStrEnZona(now);
}

function numeroDiaDesdeFechaStr(fechaStr) {
  const [y, m, d] = String(fechaStr).split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return 0;
  }
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function formatearCadenciaDiaria(fechaStr, diasAtras, horaPublicacion) {
  if (diasAtras === 0) return `Hoy · ${horaPublicacion}`;
  if (diasAtras === 1) return "Ayer";
  if (diasAtras === 2) return "Hace 2 días";
  const parts = String(fechaStr).split("-").map(Number);
  const mes = MESES_CORTOS[(parts[1] || 1) - 1] || "";
  return `${parts[2]} ${mes}`;
}

/**
 * Banco editorial diario: 21 publicaciones únicas por creador (63 en total).
 * Cada influencer publica al menos 1 contenido distinto cada día del calendario
 * sin repetirse durante 3 semanas completas.
 */
const BANCO_DIARIO_INFLUENCERS = {
  "valeria-cruz": [
    {
      slug: "pagate-primero",
      tema: "Consejo financiero",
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
      slug: "fondo-emergencia",
      tema: "Educación financiera",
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
      slug: "credito-a-favor",
      tema: "Crédito inteligente",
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
      slug: "regla-50-30-20",
      tema: "Presupuesto quincenal",
      imagen: imgAhorro,
      imagenAlt: "Libreta de presupuesto abierto con notas ordenadas sobre mesa luminosa",
      titulo: "Cómo adaptar la regla 50/30/20 cuando cobras por quincena",
      cuerpo:
        "Dividir tus ingresos en 50% necesidades, 30% estilo de vida y 20% ahorro o deuda funciona mejor cuando ajustas cada quincena según los compromisos que vencen en ese tramo. Así evitas quedarte corto en la segunda mitad del mes.",
      lista: [
        { texto: "Gastos esenciales", detalle: "Hasta 50%" },
        { texto: "Disfrute consciente", detalle: "Hasta 30%" },
        { texto: "Ahorro y metas", detalle: "Mínimo 20%" },
      ],
      accion: { label: "Revisar quincena", tab: "presupuesto-mensual" },
    },
    {
      slug: "suscripciones-silenciosas",
      tema: "Control de gastos",
      imagen: imgCredito,
      imagenAlt: "Tarjeta bancaria y notas de cargos recurrentes sobre escritorio ordenado",
      titulo: "Auditoría de 5 minutos: detecta suscripciones que ya no usas",
      cuerpo:
        "Los cobros pequeños y automáticos suelen pasar desapercibidos mes tras mes. Revisar tus estados de cuenta una vez al trimestre y cancelar servicios que no utilizaste en los últimos 30 días libera dinero inmediato para tus metas.",
      lista: [
        { texto: "Frecuencia ideal", detalle: "Cada 90 días" },
        { texto: "Criterio práctico", detalle: "0 uso en 30 días" },
        { texto: "Destino del ahorro", detalle: "Meta prioritaria" },
      ],
      accion: { label: "Ir a Checklist", tab: "checklist" },
    },
    {
      slug: "bola-de-nieve-o-avalancha",
      tema: "Estrategia de deudas",
      imagen: imgAhorro,
      imagenAlt: "Notas de amortización de deudas con lápiz y calculadora sobre mesa clara",
      titulo: "Bola de nieve vs. avalancha: cuál elegir para salir de deudas",
      cuerpo:
        "El método avalancha ahorra más intereses al atacar primero la tasa más alta, mientras que bola de nieve te da victorias rápidas al liquidar el saldo más pequeño. El mejor método siempre será el que logres sostener sin abandonar.",
      lista: [
        { texto: "Avalancha", detalle: "Menor costo total" },
        { texto: "Bola de nieve", detalle: "Mayor motivación" },
        { texto: "Clave común", detalle: "No sumar deuda nueva" },
      ],
      accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "gastos-anuales-invisibles",
      tema: "Planificación anual",
      imagen: imgEmergencia,
      imagenAlt: "Mesa serena con frasco de vidrio, libreta y planificación de gastos anuales",
      titulo: "Convierte tus gastos anuales en pequeñas cuotas mensuales sin estrés",
      cuerpo:
        "El seguro del vehículo, mantenimientos, impuestos o regalos de fin de año nunca son sorpresas: ocurren todos los años. Dividir su costo entre 12 y apartarlo cada mes evita desbalances bruscos cuando llega la fecha.",
      lista: [
        { texto: "Fórmula simple", detalle: "Total anual ÷ 12" },
        { texto: "Ejemplos típicos", detalle: "Seguro y marbete" },
        { texto: "Beneficio directo", detalle: "Cero picos de gasto" },
      ],
      accion: { label: "Planificar presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "interes-compuesto-constancia",
      tema: "Crecimiento patrimonial",
      imagen: imgAhorro,
      imagenAlt: "Cuaderno financiero con gráfico ascendente y monedas organizadas",
      titulo: "El interés compuesto premia el tiempo mucho más que el monto inicial",
      cuerpo:
        "Aportar una suma moderada cada mes de forma constante suele superar a esperar años para invertir una cantidad grande de golpe. Empezar temprano con lo que hoy puedes sostener pone el tiempo a trabajar a tu favor.",
      lista: [
        { texto: "Factor decisivo", detalle: "Años invertidos" },
        { texto: "Ritmo ganador", detalle: "Aporte mensual fijo" },
        { texto: "Enemigo silencioso", detalle: "Postergar el inicio" },
      ],
      accion: { label: "Ver mi perfil", tab: "perfil" },
    },
    {
      slug: "gastos-hormiga-presupuesto",
      tema: "Finanzas diarias",
      imagen: imgCredito,
      imagenAlt: "Taza de café junto a libreta de registro de pequeños gastos diarios",
      titulo: "No elimines todos tus cafés: asígnales un tope semanal claro",
      cuerpo:
        "Prohibirse cada gusto suele provocar recaídas de gasto impulsivo. En cambio, definir un monto fijo por semana para pequeños antojos te permite disfrutarlos sin culpa y mantener intacto el resto de tu plan.",
      lista: [
        { texto: "Enfoque sano", detalle: "Tope, no culpa" },
        { texto: "Revisión sugerida", detalle: "Cada viernes" },
        { texto: "Efecto real", detalle: "Más constancia" },
      ],
      accion: { label: "Ajustar presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "fecha-corte-vs-pago",
      tema: "Crédito inteligente",
      imagen: imgCredito,
      imagenAlt: "Calendario de mesa junto a tarjeta de crédito y marcador de fechas",
      titulo: "Dominar la diferencia entre fecha de corte y fecha límite de pago",
      cuerpo:
        "La fecha de corte cierra el ciclo de compras que pagarás ese mes; la fecha límite es el último día para saldar sin intereses. Programar tu pago 3 días antes del límite te protege ante feriados o demoras bancarias.",
      lista: [
        { texto: "Fecha de corte", detalle: "Cierra tu ciclo" },
        { texto: "Fecha límite", detalle: "Último día sin mora" },
        { texto: "Margen de seguridad", detalle: "Pagar 3 días antes" },
      ],
      accion: { label: "Abrir Wallet", tab: "wallet" },
    },
    {
      slug: "inflacion-estilo-vida",
      tema: "Educación financiera",
      imagen: imgEmergencia,
      imagenAlt: "Ambiente tranquilo de estudio con cuaderno de metas financieras",
      titulo: "Cuando suben tus ingresos, protege al menos la mitad del aumento",
      cuerpo:
        "Es natural mejorar tu calidad de vida tras un ascenso o ingreso extra, pero si tus gastos crecen al mismo ritmo nunca sentirás mayor holgura. Destinar el 50% de cada aumento al ahorro acelera tus metas sin sentir sacrificio.",
      lista: [
        { texto: "Para tu ahorro", detalle: "50% del aumento" },
        { texto: "Para disfrutar hoy", detalle: "50% restante" },
        { texto: "Resultado", detalle: "Holgura creciente" },
      ],
      accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "cuentas-con-proposito",
      tema: "Organización financiera",
      imagen: imgAhorro,
      imagenAlt: "Sobres y libreta de organización de metas sobre escritorio minimalista",
      titulo: "Separar tu dinero por propósito reduce decisiones impulsivas",
      cuerpo:
        "Cuando el dinero de la renta, el supermercado y las vacaciones vive en la misma cuenta, es fácil sobreestimar cuánto puedes gastar. Mantener espacios separados para gastos fijos, ahorro y metas vuelve obvio tu saldo real.",
      lista: [
        { texto: "Espacio 1", detalle: "Compromisos fijos" },
        { texto: "Espacio 2", detalle: "Gasto cotidiano" },
        { texto: "Espacio 3", detalle: "Ahorro intocable" },
      ],
      accion: { label: "Abrir Wallet", tab: "wallet" },
    },
    {
      slug: "check-in-quincenal",
      tema: "Hábitos de dinero",
      imagen: imgAgenda,
      imagenAlt: "Planificador quincenal abierto con café y bolígrafo junto a ventana",
      titulo: "Tu revisión financiera de 15 minutos antes de cada cobro",
      cuerpo:
        "Un día antes de recibir tu quincena, revisa qué compromisos vencen, cuánto queda disponible y si hubo alguna variación inesperada. Llegar al día de cobro con un plan escrito evita que el dinero se diluya en la primera semana.",
      lista: [
        { texto: "Cuándo hacerlo", detalle: "1 día antes de cobrar" },
        { texto: "Duración", detalle: "15 minutos" },
        { texto: "Paso clave", detalle: "Confirmar pagos fijos" },
      ],
      accion: { label: "Abrir Checklist", tab: "checklist" },
    },
    {
      slug: "prestamos-cuota-real",
      tema: "Crédito inteligente",
      imagen: imgCredito,
      imagenAlt: "Documentos financieros limpios con notas sobre cuotas y tasas",
      titulo: "Antes de firmar un préstamo, mira el costo total y no solo la cuota",
      cuerpo:
        "Una cuota pequeña a muchos años puede costarte casi el doble del monto original en intereses. Comparar la tasa efectiva, los seguros incluidos y la penalidad por abono a capital te ahorra miles a lo largo del plazo.",
      lista: [
        { texto: "Dato clave 1", detalle: "Tasa efectiva anual" },
        { texto: "Dato clave 2", detalle: "Total a pagar al final" },
        { texto: "Pregunta esencial", detalle: "¿Permite abono a capital?" },
      ],
      accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "meta-con-nombre-y-fecha",
      tema: "Metas financieras",
      imagen: imgAhorro,
      imagenAlt: "Cuaderno de metas financieras con fecha objetivo marcada",
      titulo: "Un ahorro sin nombre ni fecha termina gastándose en cualquier urgencia",
      cuerpo:
        "Decir 'quiero ahorrar más' es demasiado vago para motivarte. Cuando defines 'viaje de octubre: $45,000 en 10 meses' y conoces la cuota exacta por quincena, cada aporte se siente como un avance concreto.",
      lista: [
        { texto: "Nombre claro", detalle: "Para qué es" },
        { texto: "Monto exacto", detalle: "Cuánto cuesta" },
        { texto: "Cuota quincenal", detalle: "Total ÷ quincenas" },
      ],
      accion: { label: "Ver indicadores", tab: "perfil" },
    },
    {
      slug: "ingresos-variables-base",
      tema: "Estrategia financiera",
      imagen: imgEmergencia,
      imagenAlt: "Escritorio sereno con libreta de planificación para ingresos variables",
      titulo: "Cómo presupuestar con calma si tus ingresos varían cada mes",
      cuerpo:
        "Si recibes comisiones o ingresos independientes, construye tu presupuesto base con el promedio de tus meses más bajos. Todo lo que ingrese por encima de esa línea se reparte entre tu colchón de estabilidad y metas.",
      lista: [
        { texto: "Base mensual", detalle: "Promedio conservador" },
        { texto: "Excedentes", detalle: "Colchón + metas" },
        { texto: "Meta de respaldo", detalle: "1 mes adelantado" },
      ],
      accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "capacidad-endeudamiento",
      tema: "Salud financiera",
      imagen: imgCredito,
      imagenAlt: "Mesa de trabajo minimalista con indicadores de deuda saludable",
      titulo: "Mantén tus cuotas de deuda por debajo del 30% de tu ingreso neto",
      cuerpo:
        "Superar ese umbral reduce tu margen de maniobra ante cualquier subida de precios o gasto de salud. Si hoy estás cerca del límite, prioriza no adquirir nuevas cuotas hasta recuperar oxígeno mensual.",
      lista: [
        { texto: "Zona cómoda", detalle: "Menos del 25%" },
        { texto: "Zona de alerta", detalle: "30% a 35%" },
        { texto: "Acción inmediata", detalle: "Pausar cuotas nuevas" },
      ],
      accion: { label: "Revisar indicadores", tab: "perfil" },
    },
    {
      slug: "regla-bonos-y-extras",
      tema: "Consejo financiero",
      imagen: imgAhorro,
      imagenAlt: "Libreta con esquema de distribución de ingresos extraordinarios",
      titulo: "Fórmula 50-30-20 para aprovechar mejor cualquier ingreso extra",
      cuerpo:
        "Cuando llega un bono, reembolso o ingreso inesperado, decidir su destino antes de gastarlo marca la diferencia: destina 50% a metas o reducción de deuda, 30% a gastos futuros planificados y 20% a celebrarlo sin culpa.",
      lista: [
        { texto: "Patrimonio o deuda", detalle: "50%" },
        { texto: "Gastos próximos", detalle: "30%" },
        { texto: "Disfrute personal", detalle: "20%" },
      ],
      accion: { label: "Ir a Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "proteger-liquidez-quincena",
      tema: "Flujo personal",
      imagen: imgEmergencia,
      imagenAlt: "Vaso de agua cristalina y libreta sobre mesa clara de mañana",
      titulo: "Deja siempre un pequeño margen sin asignar para imprevistos menores",
      cuerpo:
        "Un presupuesto tan apretado que no tolera una farmacia o un traslado inesperado termina rompiéndose a mitad de semana. Reservar entre un 3% y 5% como margen flexible absorbe los pequeños roces del mes.",
      lista: [
        { texto: "Margen sugerido", detalle: "3% a 5% del ingreso" },
        { texto: "Si no se usa", detalle: "Pasa directo a ahorro" },
        { texto: "Efecto", detalle: "Menos estrés diario" },
      ],
      accion: { label: "Ajustar quincena", tab: "presupuesto-mensual" },
    },
    {
      slug: "renegociar-tarifas-fijas",
      tema: "Optimización de gastos",
      imagen: imgCredito,
      imagenAlt: "Cuaderno de servicios fijos y llamadas de revisión sobre escritorio",
      titulo: "Una llamada al año puede reducir tus servicios fijos sin perder calidad",
      cuerpo:
        "Planes de internet, telefonía, seguros y membresías bancarias suelen lanzar tarifas promocionales que no se aplican automáticamente a clientes antiguos. Revisar tus planes una vez al año puede liberar un ahorro recurrente.",
      lista: [
        { texto: "Candidatos claros", detalle: "Internet y telefonía" },
        { texto: "Revisión sugerida", detalle: "1 vez al año" },
        { texto: "Ahorro típico", detalle: "10% a 20% anual" },
      ],
      accion: { label: "Ver Checklist", tab: "checklist" },
    },
    {
      slug: "cierre-de-mes-positivo",
      tema: "Educación financiera",
      imagen: imgAhorro,
      imagenAlt: "Escritorio cálido al atardecer con cierre de mes anotado en cuaderno",
      titulo: "El cierre de mes no es para juzgarte, sino para aprender de tus números",
      cuerpo:
        "Mirar tus resultados reales con curiosidad —qué salió bien, qué categoría se desvió y qué ajustarás el próximo mes— convierte tus finanzas en una herramienta de calma y no en una fuente de culpa.",
      lista: [
        { texto: "Pregunta 1", detalle: "¿Qué funcionó bien?" },
        { texto: "Pregunta 2", detalle: "¿Dónde hubo desvío?" },
        { texto: "Pregunta 3", detalle: "¿Qué ajusto el próximo mes?" },
      ],
      accion: { label: "Ver indicadores", tab: "perfil" },
    },
  ],

  "andres-morales": [
    {
      slug: "ritual-semanal-domingo",
      tema: "Organización personal",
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
      slug: "micro-habitos-dos-minutos",
      tema: "Bienestar y hábitos",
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
    {
      slug: "regla-tres-prioridades",
      tema: "Productividad sostenible",
      imagen: imgAgenda,
      imagenAlt: "Hoja de agenda limpia con tres prioridades escritas a mano",
      titulo: "Si todo es urgente, nada avanza: elige solo tres prioridades al día",
      cuerpo:
        "Las listas interminables generan agotamiento antes de empezar. Escribir únicamente las tres tareas que realmente mueven tu día te permite cerrar la jornada con sensación real de avance y menos estrés mental.",
      lista: [
        { texto: "Límite diario", detalle: "3 tareas clave" },
        { texto: "Orden sugerido", detalle: "La más importante primero" },
        { texto: "El resto", detalle: "Lista secundaria" },
      ],
      accion: { label: "Abrir Calendario", tab: "calendario" },
    },
    {
      slug: "primeros-20-minutos",
      tema: "Rutina matutina",
      imagen: imgHabitos,
      imagenAlt: "Luz natural de mañana sobre vaso de agua y libreta sin teléfono a la vista",
      titulo: "Protege tus primeros 20 minutos del día antes de mirar pantallas",
      cuerpo:
        "Revisar mensajes y redes apenas abres los ojos pone tu mente en modo reactivo desde el primer minuto. Hidratarte, estirarte y decidir tu intención del día antes de abrir notificaciones cambia por completo tu enfoque.",
      lista: [
        { texto: "Paso 1", detalle: "Vaso de agua y luz" },
        { texto: "Paso 2", detalle: "20 min sin redes" },
        { texto: "Paso 3", detalle: "Definir enfoque del día" },
      ],
      accion: { label: "Ir a Hábitos", tab: "habitos" },
    },
    {
      slug: "bloques-enfoque-profundo",
      tema: "Gestión del tiempo",
      imagen: imgAgenda,
      imagenAlt: "Escritorio minimalista con reloj de arena, libreta y bloque de tiempo marcado",
      titulo: "Un bloque de 45 minutos sin interrupciones vale más que tres horas fragmentadas",
      cuerpo:
        "Cambiar de tarea cada pocos minutos desgasta tu atención y multiplica los errores. Agendar aunque sea un bloque protegido al día —silenciando alertas— te devuelve horas de claridad cada semana.",
      lista: [
        { texto: "Duración ideal", detalle: "45 minutos" },
        { texto: "Preparación", detalle: "Notificaciones en pausa" },
        { texto: "Cierre", detalle: "Descanso breve de 10 min" },
      ],
      accion: { label: "Ver Calendario", tab: "calendario" },
    },
    {
      slug: "no-fallar-dos-dias",
      tema: "Constancia diaria",
      imagen: imgHabitos,
      imagenAlt: "Registro de hábitos diarios con marcas continuas sobre cuaderno de papel",
      titulo: "La regla de oro de la constancia: nunca falles dos días seguidos",
      cuerpo:
        "Perder un día de tu hábito por cansancio o un imprevisto es completamente normal; el problema aparece cuando ese tropiezo se convierte en una semana de abandono. Volver al día siguiente —aunque sea en versión mínima— protege tu racha.",
      lista: [
        { texto: "Si fallas hoy", detalle: "Sin culpa ni drama" },
        { texto: "Mañana", detalle: "Versión mínima garantizada" },
        { texto: "Mentalidad", detalle: "Progreso, no perfección" },
      ],
      accion: { label: "Revisar Hábitos", tab: "habitos" },
    },
    {
      slug: "cierre-dia-cinco-minutos",
      tema: "Claridad mental",
      imagen: imgAgenda,
      imagenAlt: "Cuaderno cerrado junto a bolígrafo al final de la jornada laboral",
      titulo: "Un ritual de cierre de 5 minutos para desconectar de verdad por la noche",
      cuerpo:
        "Cuando terminas el día con pendientes rondando en tu cabeza, el descanso pierde calidad. Anotar en papel lo que queda para mañana y cerrar tu agenda le envía a tu cerebro la señal de que ya puede descansar.",
      lista: [
        { texto: "Vacía tu mente", detalle: "Anota lo pendiente" },
        { texto: "Define mañana", detalle: "Primera tarea clara" },
        { texto: "Señal final", detalle: "Cierra agenda y pantallas" },
      ],
      accion: { label: "Abrir Calendario", tab: "calendario" },
    },
    {
      slug: "agrupar-tramites-semana",
      tema: "Organización personal",
      imagen: imgAgenda,
      imagenAlt: "Lista agrupada de llamadas, pagos y trámites en planificador semanal",
      titulo: "Agrupa llamadas, pagos y trámites en una sola franja semanal",
      cuerpo:
        "Resolver diligencias sueltas durante toda la semana interrumpe tus proyectos importantes. Reservar una hora fija —por ejemplo, el miércoles al mediodía— para pagos, correos y citas administrativas despeja el resto de tu agenda.",
      lista: [
        { texto: "Bloque sugerido", detalle: "1 hora a la semana" },
        { texto: "Qué incluir", detalle: "Pagos, citas y correos" },
        { texto: "Beneficio", detalle: "Menos interrupciones" },
      ],
      accion: { label: "Ir a Checklist", tab: "checklist" },
    },
    {
      slug: "entorno-disena-habitos",
      tema: "Bienestar y hábitos",
      imagen: imgHabitos,
      imagenAlt: "Espacio ordenado con botella de agua, tenis y libro listos para la rutina",
      titulo: "Haz que el hábito bueno sea obvio y el distractor un poco más incómodo",
      cuerpo:
        "Tu entorno decide más que tu motivación. Dejar el libro sobre la almohada, la botella de agua en tu escritorio o las zapatillas junto a la puerta hace que cumplir tu rutina requiera casi cero esfuerzo mental.",
      lista: [
        { texto: "Para hábitos positivos", detalle: "A la vista y listos" },
        { texto: "Para distracciones", detalle: "Fuera de alcance" },
        { texto: "Resultado", detalle: "Menos fricción diaria" },
      ],
      accion: { label: "Abrir Hábitos", tab: "habitos" },
    },
    {
      slug: "pausas-activas-energia",
      tema: "Energía y enfoque",
      imagen: imgHabitos,
      imagenAlt: "Ventana soleada con vaso de agua y pausa breve en medio de la jornada",
      titulo: "Descansar 5 minutos cada hora evita el agotamiento de la tarde",
      cuerpo:
        "Seguir frente a la pantalla cuando ya perdiste concentración suele hacerte tardar el doble. Levantarte, mirar lejos de la pantalla, respirar profundo y caminar dos minutos reinicia tu atención de forma inmediata.",
      lista: [
        { texto: "Cadencia útil", detalle: "5 min cada 55 min" },
        { texto: "Mejor pausa", detalle: "Sin teléfono en mano" },
        { texto: "Impacto", detalle: "Más energía a las 4 p. m." },
      ],
      accion: { label: "Ir a Hábitos", tab: "habitos" },
    },
    {
      slug: "margen-entre-citas",
      tema: "Gestión de agenda",
      imagen: imgAgenda,
      imagenAlt: "Calendario diario con espacios respirables entre reuniones y citas",
      titulo: "Deja al menos 15 minutos de colchón entre compromisos importantes",
      cuerpo:
        "Encadenar reuniones o diligencias una detrás de otra convierte cualquier retraso pequeño en estrés acumulado para todo el día. Esos 15 minutos intermedios te sirven para trasladarte, anotar acuerdos y llegar presente.",
      lista: [
        { texto: "Colchón mínimo", detalle: "15 minutos" },
        { texto: "Uso ideal", detalle: "Notas y respiro" },
        { texto: "Evita", detalle: "Efecto dominó de atrasos" },
      ],
      accion: { label: "Abrir Calendario", tab: "calendario" },
    },
    {
      slug: "habito-ancla-diario",
      tema: "Construcción de hábitos",
      imagen: imgHabitos,
      imagenAlt: "Taza de café junto a libreta de hábitos matutinos sobre mesa de madera",
      titulo: "Conecta un hábito nuevo a algo que ya haces todos los días sin pensarlo",
      cuerpo:
        "La fórmula 'después de [rutina actual], haré [hábito nuevo]' funciona porque aprovecha señales que tu cerebro ya tiene automatizadas. Ejemplo: después de servir mi café, reviso mis 3 prioridades del día.",
      lista: [
        { texto: "Ancla natural", detalle: "Café, ducha o almuerzo" },
        { texto: "Acción nueva", detalle: "Simple y específica" },
        { texto: "Ventaja", detalle: "No depende de recordar" },
      ],
      accion: { label: "Configurar Hábitos", tab: "habitos" },
    },
    {
      slug: "higiene-notificaciones",
      tema: "Enfoque digital",
      imagen: imgAgenda,
      imagenAlt: "Escritorio limpio con agenda en papel y ambiente libre de distracciones",
      titulo: "Silencia las notificaciones que no requieran tu respuesta inmediata",
      cuerpo:
        "Cada aviso en pantalla interrumpe tu pensamiento y toma varios minutos volver a concentrarte. Dejar activas solo alertas de personas clave y recordatorios importantes reduce el ruido mental desde hoy mismo.",
      lista: [
        { texto: "Mantener activas", detalle: "Llamadas y recordatorios" },
        { texto: "Desactivar", detalle: "Promociones y redes" },
        { texto: "Revisión", detalle: "En horarios elegidos" },
      ],
      accion: { label: "Ir a Hábitos", tab: "habitos" },
    },
    {
      slug: "regla-dos-minutos-pendientes",
      tema: "Orden cotidiano",
      imagen: imgAgenda,
      imagenAlt: "Lista de tareas breves resueltas y tachadas en libreta limpia",
      titulo: "Si un pendiente toma menos de dos minutos, resuélvelo de una vez",
      cuerpo:
        "Confirmar una cita, responder un mensaje breve o guardar un comprobante cuesta más energía si lo pospones cinco veces que si lo haces al instante. Limpiar esos micropendientes mantiene ligera tu lista.",
      lista: [
        { texto: "Umbral práctico", detalle: "Menos de 2 minutos" },
        { texto: "Cuándo aplicarlo", detalle: "Al cerrar cada bloque" },
        { texto: "Evita", detalle: "Acumulación de pequeños temas" },
      ],
      accion: { label: "Ver Calendario", tab: "calendario" },
    },
    {
      slug: "sueno-base-disciplina",
      tema: "Bienestar diario",
      imagen: imgHabitos,
      imagenAlt: "Mesa nocturna tranquila con libro, vaso de agua y luz cálida tenue",
      titulo: "Dormir bien es la base silenciosa de tu disciplina y tus decisiones",
      cuerpo:
        "Cuando duermes poco, cuesta más sostener hábitos, planificar con calma y resistir compras impulsivas. Fijar una hora de apagado de pantallas 30 minutos antes de acostarte mejora todo tu día siguiente.",
      lista: [
        { texto: "Desconexión previa", detalle: "30 min antes de dormir" },
        { texto: "Hora objetivo", detalle: "Constante entre semana" },
        { texto: "Beneficio", detalle: "Mejor criterio y energía" },
      ],
      accion: { label: "Registrar Hábito", tab: "habitos" },
    },
    {
      slug: "orden-superficie-trabajo",
      tema: "Claridad visual",
      imagen: imgAgenda,
      imagenAlt: "Escritorio despejado con solo libreta, lápiz y taza de té",
      titulo: "Despejar tu mesa al terminar el día te regala un arranque más ligero mañana",
      cuerpo:
        "Empezar la mañana frente a papeles y objetos acumulados genera fricción antes de dar el primer paso. Dos minutos al cerrar la tarde para dejar solo lo esencial cambian tu estado de ánimo al día siguiente.",
      lista: [
        { texto: "Tiempo real", detalle: "2 minutos al cerrar" },
        { texto: "Qué dejar", detalle: "Solo lo de mañana" },
        { texto: "Sensación", detalle: "Inicio limpio y claro" },
      ],
      accion: { label: "Ir a Hábitos", tab: "habitos" },
    },
    {
      slug: "caminata-pensar-claro",
      tema: "Bienestar y claridad",
      imagen: imgHabitos,
      imagenAlt: "Luz matinal cálida y espacio de calma para pausa de movimiento",
      titulo: "Una caminata de 15 minutos sin audífonos ordena ideas mejor que mirar la pantalla",
      cuerpo:
        "Cuando una decisión o problema parece atascado, darle espacio a tu mente mientras caminas a paso tranquilo suele destrabar soluciones que no aparecían sentado frente al escritorio.",
      lista: [
        { texto: "Duración mínima", detalle: "15 minutos" },
        { texto: "Detalle clave", detalle: "Sin consumir contenido" },
        { texto: "Resultado", detalle: "Ideas más claras" },
      ],
      accion: { label: "Abrir Hábitos", tab: "habitos" },
    },
    {
      slug: "decir-no-con-criterio",
      tema: "Prioridades reales",
      imagen: imgAgenda,
      imagenAlt: "Agenda abierta mostrando bloques protegidos para prioridades personales",
      titulo: "Cada 'sí' sin pensar le quita espacio a lo que de verdad importa",
      cuerpo:
        "Antes de aceptar un compromiso nuevo, revisa tu calendario real de la semana. Responder 'déjame verificar mi agenda y te confirmo' te da tiempo para proteger tu energía y cumplir mejor con lo que ya elegiste.",
      lista: [
        { texto: "Frase aliada", detalle: "Revisaré mi agenda hoy" },
        { texto: "Filtro clave", detalle: "¿Aporta o solo llena?" },
        { texto: "Ganancia", detalle: "Tiempo protegido" },
      ],
      accion: { label: "Revisar Calendario", tab: "calendario" },
    },
    {
      slug: "preparar-manana-noche-anterior",
      tema: "Rutina práctica",
      imagen: imgHabitos,
      imagenAlt: "Mesa lista por la noche con cuaderno abierto y elementos para la mañana",
      titulo: "Prepara la noche anterior tres detalles que te ahorran prisa al despertar",
      cuerpo:
        "Dejar lista la ropa, el bolso o tu primera tarea anotada la noche previa elimina decenas de microdecisiones matutinas. Así arrancas el día con calma y sin esa sensación de ir corriendo desde temprano.",
      lista: [
        { texto: "Detalle 1", detalle: "Ropa y llaves listas" },
        { texto: "Detalle 2", detalle: "Primera prioridad escrita" },
        { texto: "Detalle 3", detalle: "Desayuno o agua previstos" },
      ],
      accion: { label: "Ir a Hábitos", tab: "habitos" },
    },
    {
      slug: "revision-mitad-de-semana",
      tema: "Organización personal",
      imagen: imgAgenda,
      imagenAlt: "Planificador abierto a mitad de semana con ajustes simples",
      titulo: "El ajuste de miércoles: 5 minutos para recalibrar tu semana sin culpa",
      cuerpo:
        "Casi ninguna semana sale exactamente como se planeó el domingo, y está bien. Hacer una pausa breve el miércoles para mover lo que cambió de lugar evita arrastrar pendientes desactualizados hasta el viernes.",
      lista: [
        { texto: "Día ideal", detalle: "Miércoles mediodía" },
        { texto: "Duración", detalle: "5 minutos" },
        { texto: "Acción", detalle: "Reordenar sin culparte" },
      ],
      accion: { label: "Abrir Calendario", tab: "calendario" },
    },
    {
      slug: "celebrar-pequenos-avances",
      tema: "Motivación sostenible",
      imagen: imgHabitos,
      imagenAlt: "Cuaderno de seguimiento con logros semanales destacados bajo luz natural",
      titulo: "Registrar lo que sí cumpliste hoy fortalece el hábito más que contar lo que faltó",
      cuerpo:
        "Solemos fijarnos solo en la tarea que quedó pendiente e ignorar todo lo que sí avanzamos. Marcar tus logros diarios en tu seguimiento refuerza tu confianza y hace que quieras repetir mañana.",
      lista: [
        { texto: "Al cerrar el día", detalle: "Anota 3 avances reales" },
        { texto: "Escala", detalle: "Incluso pasos pequeños" },
        { texto: "Efecto", detalle: "Constancia a largo plazo" },
      ],
      accion: { label: "Ver Hábitos", tab: "habitos" },
    },
  ],

  "camila-reyes": [
    {
      slug: "compras-inteligentes-despensa",
      tema: "Consumo inteligente",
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
      ownerAccion: { label: "Abrir Tienda", tab: "compras" },
    },
    {
      slug: "regla-48-horas-compras",
      tema: "Consumo consciente",
      imagen: imgCredito,
      imagenAlt: "Mesa ordenada con libreta de lista de deseos y pausa reflexiva antes de comprar",
      titulo: "La regla de las 48 horas que frena casi todas las compras por impulso",
      cuerpo:
        "Cuando veas algo no planificado en oferta o en redes, anótalo y espera 48 horas antes de pagarlo. En la mayoría de los casos la emoción inicial baja y descubres que preferías conservar ese dinero para una meta real.",
      lista: [
        { texto: "Pausa mínima", detalle: "48 horas" },
        { texto: "Aplica desde", detalle: "Gastos no previstos" },
        { texto: "Resultado común", detalle: "Menos arrepentimiento" },
      ],
      accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "menu-base-semanal",
      tema: "Economía del hogar",
      imagen: imgCompras,
      imagenAlt: "Ingredientes frescos de mercado y frascos organizados para menú semanal",
      titulo: "Planear cinco comidas base reduce el desperdicio y los pedidos de último minuto",
      cuerpo:
        "No necesitas un menú rígido para toda la semana: elegir cinco preparaciones simples con ingredientes que se comparten entre sí evita tirar vegetales olvidados y recorta los gastos improvisados de delivery.",
      lista: [
        { texto: "Comidas base", detalle: "5 ideas versátiles" },
        { texto: "Ahorro directo", detalle: "Menos desperdicio" },
        { texto: "Tiempo de armado", detalle: "10 min antes de comprar" },
      ],
      accion: { label: "Ir a Presupuesto", tab: "presupuesto-mensual" },
      ownerAccion: { label: "Abrir Tienda", tab: "compras" },
    },
    {
      slug: "precio-por-unidad",
      tema: "Supermercado práctico",
      imagen: imgCompras,
      imagenAlt: "Despensa doméstica con granos, aceites y etiquetas claras de porciones",
      titulo: "Compara siempre el precio por libra o litro: el empaque grande no siempre gana",
      cuerpo:
        "Muchas presentaciones 'familiares' o promociones 2x1 tienen un costo por unidad igual o mayor al formato regular, o terminan venciéndose antes de consumirse. Mirar la etiqueta por peso revela el verdadero ahorro.",
      lista: [
        { texto: "Dato clave", detalle: "Precio por kg o litro" },
        { texto: "Trampa común", detalle: "Compro de más y vence" },
        { texto: "Mejor hábito", detalle: "Comparar 2 marcas" },
      ],
      accion: { label: "Revisar Presupuesto", tab: "presupuesto-mensual" },
      ownerAccion: { label: "Abrir Tienda", tab: "compras" },
    },
    {
      slug: "marcas-blancas-prueba",
      tema: "Ahorro en casa",
      imagen: imgCompras,
      imagenAlt: "Frascos de vidrio con alimentos básicos de despensa bien conservados",
      titulo: "Prueba cambiar cinco productos básicos a marca del supermercado este mes",
      cuerpo:
        "En artículos como arroz, avena, papel de cocina, legumbres o productos de limpieza, las marcas propias suelen ofrecer la misma calidad con un precio 15% a 30% menor. Haz la prueba gradual y quédate solo con las que te convenzan.",
      lista: [
        { texto: "Ahorro promedio", detalle: "15% a 30%" },
        { texto: "Dónde empezar", detalle: "Básicos y limpieza" },
        { texto: "Regla justa", detalle: "Calidad primero" },
      ],
      accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
      ownerAccion: { label: "Abrir Tienda", tab: "compras" },
    },
    {
      slug: "no-comprar-con-hambre",
      tema: "Hábitos de compra",
      imagen: imgCompras,
      imagenAlt: "Bolsa reutilizable con frutas, vegetales y lista de compra en papel",
      titulo: "Ir al supermercado después de comer protege tu presupuesto más de lo que crees",
      cuerpo:
        "Cuando compras con hambre o cansancio al final del día, el carrito se llena de snacks, bebidas y comidas listas que no estaban en el plan. Elegir una hora tranquila con lista en mano hace tu compra más rápida y económica.",
      lista: [
        { texto: "Mejor momento", detalle: "Sin hambre ni prisa" },
        { texto: "Acompañante ideal", detalle: "Lista por pasillos" },
        { texto: "Ahorro invisible", detalle: "Cero snacks impulsivos" },
      ],
      accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "frutas-verduras-temporada",
      tema: "Consumo inteligente",
      imagen: imgCompras,
      imagenAlt: "Vegetales y frutas frescas de temporada sobre mesa de cocina luminosa",
      titulo: "Elegir frutas y vegetales de temporada mejora el sabor y cuida tu bolsillo",
      cuerpo:
        "Los productos en plena cosecha local cuestan menos, duran más en tu nevera y aportan mejor sabor que los importados fuera de temporada. Adaptar tus ensaladas y meriendas al calendario agrícola rinde mucho más.",
      lista: [
        { texto: "Ventaja 1", detalle: "Mejor precio semanal" },
        { texto: "Ventaja 2", detalle: "Más frescura y sabor" },
        { texto: "Truco extra", detalle: "Congelar porciones listas" },
      ],
      accion: { label: "Ir a Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "costo-por-uso",
      tema: "Compras duraderas",
      imagen: imgAhorro,
      imagenAlt: "Cuaderno de decisiones de compra evaluando calidad y durabilidad",
      titulo: "Evalúa tus compras importantes por costo por uso, no solo por la etiqueta",
      cuerpo:
        "Un calzado cómodo que usas 200 veces al año o un electrodoméstico duradero suele salir mucho más barato que reemplazar versiones frágiles cada pocos meses. Invertir mejor en lo que usas a diario ahorra a largo plazo.",
      lista: [
        { texto: "Fórmula simple", detalle: "Precio ÷ veces de uso" },
        { texto: "Dónde invertir", detalle: "Artículos de uso diario" },
        { texto: "Dónde ahorrar", detalle: "Modas pasajeras" },
      ],
      accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "revision-nevera-viernes",
      tema: "Cero desperdicio",
      imagen: imgCompras,
      imagenAlt: "Contenedores ordenados con ingredientes frescos listos para cocinar",
      titulo: "La noche de 'vaciar la nevera' ahorra una cena completa cada semana",
      cuerpo:
        "Antes de hacer la compra nueva, organiza una cena creativa con los vegetales, proteínas o acompañantes que quedaron en la nevera. Evitas botar comida que ya pagaste y liberas espacio para lo fresco.",
      lista: [
        { texto: "Día ideal", detalle: "Antes del súper" },
        { texto: "Platos aliados", detalle: "Salteados, sopas o bowls" },
        { texto: "Ahorro mensual", detalle: "4 comidas rescatadas" },
      ],
      accion: { label: "Ir a Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "ahorro-energia-hogar",
      tema: "Finanzas del hogar",
      imagen: imgEmergencia,
      imagenAlt: "Sala luminosa con luz natural y ventilación eficiente en casa",
      titulo: "Tres ajustes sencillos en casa que bajan tu factura eléctrica mes tras mes",
      cuerpo:
        "Limpiar los filtros del aire acondicionado, mantenerlo en 24 °C con apoyo de abanico y desconectar cargadores o equipos en reposo reduce el consumo eléctrico sin renunciar a tu comodidad diaria.",
      lista: [
        { texto: "Temperatura eficiente", detalle: "24 °C a 25 °C" },
        { texto: "Mantenimiento", detalle: "Filtros limpios al mes" },
        { texto: "Impacto", detalle: "Menos factura fija" },
      ],
      accion: { label: "Ver Checklist", tab: "checklist" },
    },
    {
      slug: "salidas-con-presupuesto",
      tema: "Disfrute inteligente",
      imagen: imgAgenda,
      imagenAlt: "Planificador de salidas y cenas con presupuesto previo definido",
      titulo: "Planear tus salidas con anticipación hace que las disfrutes el doble",
      cuerpo:
        "Salir a cenar o tomar un brunch forma parte de una vida equilibrada. Revisar el menú antes de ir y apartar ese monto en tu presupuesto quincenal te permite disfrutar la experiencia sin sorpresas al final del mes.",
      lista: [
        { texto: "Paso previo", detalle: "Estimar consumo real" },
        { texto: "En tu presupuesto", detalle: "Categoría de salidas" },
        { texto: "Resultado", detalle: "Disfrute sin culpa" },
      ],
      accion: { label: "Ajustar presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "descuentos-reales-vs-trampa",
      tema: "Consumo inteligente",
      imagen: imgCredito,
      imagenAlt: "Libreta con comparación de precios antes y durante temporadas de ofertas",
      titulo: "Un 40% de descuento en algo que no necesitabas sigue siendo un 60% de gasto",
      cuerpo:
        "Las temporadas de descuentos solo juegan a tu favor cuando compras artículos que ya estaban en tu lista y cuyo precio previo conocías. Si no lo habrías comprado la semana pasada, probablemente no es un ahorro.",
      lista: [
        { texto: "Regla de oro", detalle: "Solo si estaba en lista" },
        { texto: "Verificación", detalle: "Comparar precio previo" },
        { texto: "Enfoque", detalle: "Ahorrar es conservar" },
      ],
      accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "mantenimiento-preventivo",
      tema: "Economía del hogar",
      imagen: imgAgenda,
      imagenAlt: "Calendario doméstico con recordatorios de mantenimiento preventivo",
      titulo: "El mantenimiento preventivo cuesta una fracción de una reparación urgente",
      cuerpo:
        "Cambiar el aceite a tiempo, revisar una pequeña filtración o hacer tu chequeo dental anual evita facturas grandes de emergencia. Agendar recordatorios semestrales protege tanto tu salud como tu bolsillo.",
      lista: [
        { texto: "Hogar y vehículo", detalle: "Chequeo cada 6 meses" },
        { texto: "Salud personal", detalle: "Revisiones al día" },
        { texto: "Ahorro real", detalle: "Evita urgencias caras" },
      ],
      accion: { label: "Abrir Calendario", tab: "calendario" },
    },
    {
      slug: "cafe-y-almuerzo-preparado",
      tema: "Ahorro cotidiano",
      imagen: imgCompras,
      imagenAlt: "Preparación casera ordenada con café y alimentos frescos para llevar",
      titulo: "Llevar tu almuerzo solo tres días a la semana genera un ahorro sorprendente",
      cuerpo:
        "No hace falta cocinar los siete días ni renunciar a comer fuera con compañeros. Preparar porciones extra en la cena tres veces por semana reduce a la mitad tu gasto de comidas laborales sin sobrecargar tu rutina.",
      lista: [
        { texto: "Meta realista", detalle: "3 días por semana" },
        { texto: "Truco práctico", detalle: "Cocinar doble porción" },
        { texto: "Ahorro mensual", detalle: "Notorio al cierre" },
      ],
      accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "compras-al-por-mayor-criterio",
      tema: "Despensa inteligente",
      imagen: imgCompras,
      imagenAlt: "Despensa seca bien etiquetada con frascos herméticos de granos y especias",
      titulo: "Qué sí conviene comprar al por mayor y qué es mejor llevar en formato pequeño",
      cuerpo:
        "Artículos no perecederos que usas siempre —papel, detergente, granos secos o aceite— rinden mucho en formato grande si tienes dónde almacenarlos. En cambio, salsas nuevas o perecederos suelen desperdiciarse en envases gigantes.",
      lista: [
        { texto: "Sí al por mayor", detalle: "Limpieza y granos secos" },
        { texto: "Mejor pequeño", detalle: "Perecederos y pruebas" },
        { texto: "Requisito", detalle: "Espacio ordenado" },
      ],
      accion: { label: "Ir a Presupuesto", tab: "presupuesto-mensual" },
      ownerAccion: { label: "Abrir Tienda", tab: "compras" },
    },
    {
      slug: "lista-de-regalos-anual",
      tema: "Planificación del hogar",
      imagen: imgAgenda,
      imagenAlt: "Calendario de cumpleaños y fechas especiales anotado con anticipación",
      titulo: "Anota los cumpleaños del año y compra regalos sin presión de última hora",
      cuerpo:
        "Comprar un regalo el mismo día casi siempre te hace pagar más por falta de opciones. Tener las fechas en tu calendario te deja aprovechar buenas ideas a tiempo y elegir detalles más significativos gastando menos.",
      lista: [
        { texto: "Anticipación", detalle: "2 a 3 semanas antes" },
        { texto: "Tope claro", detalle: "Presupuesto por ocasión" },
        { texto: "Ventaja", detalle: "Mejores opciones" },
      ],
      accion: { label: "Abrir Calendario", tab: "calendario" },
    },
    {
      slug: "inventario-primero-en-entrar",
      tema: "Despensa ordenada",
      imagen: imgCompras,
      imagenAlt: "Estante de cocina organizado con frascos visibles al frente",
      titulo: "Aplica la regla de restaurantes en tu cocina: lo más antiguo va al frente",
      cuerpo:
        "Al guardar la compra nueva detrás de lo que ya tenías en la nevera y alacena, aseguras que los productos con fecha más próxima se consuman primero. Un gesto de 2 minutos que evita tirar dinero a la basura.",
      lista: [
        { texto: "Al frente", detalle: "Lo que vence antes" },
        { texto: "Detrás", detalle: "Lo recién comprado" },
        { texto: "Tiempo", detalle: "Solo 2 minutos" },
      ],
      accion: { label: "Ir a Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "comparar-delivery-vs-recoger",
      tema: "Consumo inteligente",
      imagen: imgCredito,
      imagenAlt: "Notas comparativas de costos de envío y propinas en pedidos diarios",
      titulo: "Fíjate en el costo oculto de las apps de envío antes de confirmar tu pedido",
      cuerpo:
        "Entre recargo de plataforma, envío y tarifa de servicio, un pedido a domicilio puede subir entre 25% y 40% sobre el precio del local. Cuando te quede de camino, pasar a recogerlo conserva ese margen en tu bolsillo.",
      lista: [
        { texto: "Sobrecosto típico", detalle: "25% a 40% extra" },
        { texto: "Alternativa", detalle: "Recoger en el local" },
        { texto: "O mejor", detalle: "Reservar y disfrutar allí" },
      ],
      accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "una-cosa-entra-una-sale",
      tema: "Minimalismo práctico",
      imagen: imgHabitos,
      imagenAlt: "Espacio doméstico despejado con pocos objetos bien elegidos",
      titulo: "La regla 'uno entra, uno sale' mantiene tu hogar ordenado y frena compras de más",
      cuerpo:
        "Antes de comprar una prenda, utensilio o accesorio nuevo, decide cuál artículo similar donarás o reemplazarás. Ese filtro rápido evita acumular objetos duplicados y hace que solo compres lo que realmente mejora tu rutina.",
      lista: [
        { texto: "Pregunta filtro", detalle: "¿A qué reemplaza?" },
        { texto: "Aplica genial a", detalle: "Ropa y cocina" },
        { texto: "Efecto", detalle: "Menos desorden y gasto" },
      ],
      accion: { label: "Ir a Hábitos", tab: "habitos" },
    },
    {
      slug: "conservacion-frescos-casa",
      tema: "Economía del hogar",
      imagen: imgCompras,
      imagenAlt: "Hierbas frescas, vegetales lavados y recipientes de vidrio en cocina luminosa",
      titulo: "Guardar bien tus vegetales al llegar del mercado duplica su duración",
      cuerpo:
        "Secar las hojas verdes antes de guardarlas con una servilleta absorbente y separar frutas que aceleran la maduración (como guineos o tomates) mantiene tu compra fresca toda la semana sin perder calidad.",
      lista: [
        { texto: "Hojas verdes", detalle: "Secas en envase cerrado" },
        { texto: "Frutas climatéricas", detalle: "Separadas del resto" },
        { texto: "Ganancia", detalle: "Duran hasta el doble" },
      ],
      accion: { label: "Ver Presupuesto", tab: "presupuesto-mensual" },
    },
    {
      slug: "compra-dos-tiempos",
      tema: "Supermercado práctico",
      imagen: imgCompras,
      imagenAlt: "Canasta ligera de frescos complementando una despensa mensual ordenada",
      titulo: "Divide tu compra en despensa quincenal y reposición breve de frescos",
      cuerpo:
        "Comprar secos y limpieza una vez por quincena, y hacer una parada corta a mitad de semana solo para frutas, pan o vegetales frescos, reduce visitas innecesarias a los pasillos donde más ocurren las tentaciones.",
      lista: [
        { texto: "Compra grande", detalle: "1 vez por quincena" },
        { texto: "Parada de frescos", detalle: "Solo 5 artículos" },
        { texto: "Resultado", detalle: "Menos gasto y desperdicio" },
      ],
      accion: { label: "Revisar Presupuesto", tab: "presupuesto-mensual" },
      ownerAccion: { label: "Abrir Tienda", tab: "compras" },
    },
  ],
};

/**
 * Banco diario de orientación legal dominicana publicado por Lic. Ricardo
 * (jurisdicción de República Dominicana: Ley 63-17, DGII, ProUsuario,
 * Pro Consumidor, Código de Trabajo, contratos, seguros y consumidor).
 */
const BANCO_DIARIO_ABOGADO = [
  {
    slug: "marbete-dgii-ley-63-17",
    tema: "Ley 63-17 · DGII",
    imagen: imgTransito,
    imagenAlt: "Carpeta de documentos vehiculares, llave de auto y bolígrafo sobre mesa travertino",
    titulo: "Marbete DGII y Ley 63-17: por qué conviene renovar antes del cierre en línea",
    cuerpo:
      "La renovación anual del Impuesto de Circulación de Vehículos (marbete) se habilita primero en línea en el portal oficial de la DGII y en entidades autorizadas. Dejar vencer el plazo oficial genera recargo automático y expone el vehículo a fiscalización y retención por parte de la DIGESETT conforme a la Ley 63-17.",
    lista: [
      { texto: "Entidad recaudadora", detalle: "DGII (dgii.gov.do)" },
      { texto: "Base legal", detalle: "Ley 63-17 de Tránsito" },
      { texto: "Recomendación", detalle: "Pagar en línea antes del cierre" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "prousuario-cargos-no-reconocidos",
    tema: "Derecho Bancario · RD",
    imagen: imgLegal,
    imagenAlt: "Balanza de latón, libreta jurídica y pluma estilográfica sobre mesa de piedra",
    titulo: "Cargos no reconocidos en tu tarjeta en RD: pasos ante el banco y ProUsuario",
    cuerpo:
      "Si detectas un consumo que no realizaste, repórtalo de inmediato a tu banco y exige tu número de reclamación por escrito. Conforme al Reglamento de Protección al Usuario de Productos y Servicios Financieros de la Superintendencia de Bancos, si la entidad no responde en plazo o rechaza sin sustento, puedes elevar tu caso gratuitamente ante ProUsuario.",
    lista: [
      { texto: "Primer paso", detalle: "Reclamación formal en tu banco" },
      { texto: "Respaldo clave", detalle: "Número de caso y fecha" },
      { texto: "Segunda instancia", detalle: "ProUsuario (SB)" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "seguro-obligatorio-ley-146-02",
    tema: "Seguros · Ley 146-02",
    imagen: imgTransito,
    imagenAlt: "Llave de vehículo, libreta de trámites y documentos de póliza sobre escritorio limpio",
    titulo: "Seguro obligatorio de vehículos en RD: qué exige la Ley 146-02 al circular",
    cuerpo:
      "En República Dominicana todo vehículo de motor debe circular con una póliza vigente de responsabilidad civil frente a terceros (seguro de ley). Circular con el marbete al día pero con el seguro vencido constituye una infracción sancionada por la Ley 63-17 y te deja sin cobertura mínima ante un accidente.",
    lista: [
      { texto: "Marco legal", detalle: "Ley 146-02 y Ley 63-17" },
      { texto: "Documento a portar", detalle: "Marbete de seguro vigente" },
      { texto: "Consejo práctico", detalle: "Verifica fecha de vencimiento hoy" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "pro-consumidor-garantias-ley-358-05",
    tema: "Consumidor · Ley 358-05",
    imagen: imgLegal,
    imagenAlt: "Escritorio editorial jurídico con balanza minimalista y cuaderno legal",
    titulo: "Garantía y devoluciones en comercios de RD: qué protege la Ley 358-05",
    cuerpo:
      "La Ley General de Protección de los Derechos del Consumidor (Ley 358-05) prohíbe cláusulas abusivas como 'no se aceptan devoluciones' cuando un producto presenta defectos de fábrica o no corresponde a lo ofertado. Conserva siempre tu factura fiscal y el comprobante de garantía por escrito.",
    lista: [
      { texto: "Ley aplicable", detalle: "Ley 358-05 (Pro Consumidor)" },
      { texto: "Prueba esencial", detalle: "Factura y garantía escrita" },
      { texto: "Canal de reclamo", detalle: "proconsumidor.gob.do" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "documentos-digesett-ley-63-17",
    tema: "Tránsito · DIGESETT",
    imagen: imgTransito,
    imagenAlt: "Documentación vehicular ordenada con llave de auto sobre superficie clara",
    titulo: "Los cuatro documentos que exige la Ley 63-17 en un retén de la DIGESETT",
    cuerpo:
      "Al conducir en República Dominicana debes portar licencia de conducir vigente, matrícula del vehículo (o copia legible según el caso), póliza de seguro vigente y marbete al día adherido al cristal delantero. Además, tienes derecho a recibir una explicación clara del motivo de la fiscalización y tu copia del acta de infracción.",
    lista: [
      { texto: "Obligatorios", detalle: "Licencia, matrícula y seguro" },
      { texto: "En el parabrisas", detalle: "Marbete DGII vigente" },
      { texto: "Tu derecho", detalle: "Recibir acta detallada" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "gastos-educativos-ley-179-09-dgii",
    tema: "Impuestos · DGII",
    imagen: imgLegal,
    imagenAlt: "Libreta jurídica con bolígrafo de latón y balanza minimalista",
    titulo: "Asalariados en RD: aprovecha la deducción de gastos educativos (Ley 179-09)",
    cuerpo:
      "Si pagas Impuesto Sobre la Renta como asalariado y cubres estudios propios o de tus hijos, la Ley 179-09 te permite reportar comprobantes fiscales válidos para crédito fiscal (NCF B01) ante la DGII dentro del calendario anual y obtener un saldo a favor o reembolso.",
    lista: [
      { texto: "Base legal", detalle: "Ley 179-09 (DGII)" },
      { texto: "Requisito clave", detalle: "Facturas con NCF B01" },
      { texto: "Plataforma", detalle: "Oficina Virtual DGII" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "alquiler-vivienda-contrato-rd",
    tema: "Contratos · RD",
    imagen: imgLegal,
    imagenAlt: "Cuaderno legal oscuro, pluma de latón y balanza de justicia sobre piedra clara",
    titulo: "Antes de firmar o renovar un contrato de alquiler en República Dominicana",
    cuerpo:
      "Revisa con detalle el monto del depósito de garantía, el plazo de preaviso para no renovar, el porcentaje de ajuste anual y quién asume reparaciones mayores frente al mantenimiento cotidiano. Todo acuerdo verbal debe quedar por escrito y, de preferencia, legalizado ante notario.",
    lista: [
      { texto: "Cláusula crítica", detalle: "Plazo de preaviso y renovación" },
      { texto: "Depósito", detalle: "Condiciones de devolución" },
      { texto: "Respaldo", detalle: "Inventario de entrega firmado" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "ley-172-13-historial-crediticio",
    tema: "Datos y Crédito · Ley 172-13",
    imagen: imgLegal,
    imagenAlt: "Balanza de justicia y carpeta legal minimalista sobre escritorio",
    titulo: "Ley 172-13 en RD: tu derecho a revisar y corregir errores en tu historial crediticio",
    cuerpo:
      "La Ley 172-13 de Protección de Datos Personales te otorga el derecho gratuito de consultar tu reporte de crédito periódicamente y exigir la rectificación de deudas ya saldadas o información inexacta ante el buró de crédito y la entidad aportante.",
    lista: [
      { texto: "Ley aplicable", detalle: "Ley 172-13 (Hábeas Data)" },
      { texto: "Derecho clave", detalle: "Rectificar deudas saldadas" },
      { texto: "Respaldo útil", detalle: "Carta de saldo original" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "regalia-pascual-codigo-trabajo",
    tema: "Laboral · Ley 16-92",
    imagen: imgLegal,
    imagenAlt: "Escritorio jurídico minimalista con balanza y cuaderno de derecho laboral",
    titulo: "Salario de Navidad en RD: fecha límite legal y exención de ISR (Ley 16-92)",
    cuerpo:
      "El artículo 219 del Código de Trabajo establece que el salario de Navidad equivale a la duodécima parte del salario ordinario devengado durante el año calendario, debe pagarse a más tardar el 20 de diciembre y está exento del Impuesto Sobre la Renta hasta el tope legal de cinco salarios mínimos.",
    lista: [
      { texto: "Fecha límite", detalle: "20 de diciembre" },
      { texto: "Base legal", detalle: "Arts. 219–222 Ley 16-92" },
      { texto: "Beneficio fiscal", detalle: "Exento hasta tope de ley" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "retencion-vehiculo-ley-63-17",
    tema: "Tránsito · Ley 63-17",
    imagen: imgTransito,
    imagenAlt: "Llave de automóvil y documentos legales sobre mesa minimalista",
    titulo: "Cuándo puede la DIGESETT retener un vehículo según la Ley 63-17",
    cuerpo:
      "La retención del vehículo procede en supuestos específicos previstos por la Ley 63-17, como circular sin seguro vigente, sin placa, sin marbete una vez vencido el plazo o en estado de embriaguez. Si ocurre, solicita siempre el inventario oficial del vehículo antes de su traslado al centro de retención.",
    lista: [
      { texto: "Causas típicas", detalle: "Sin seguro, placa o marbete" },
      { texto: "Precaución", detalle: "Exigir inventario del vehículo" },
      { texto: "Normativa", detalle: "Ley 63-17 y reglamento" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "indotel-cancelacion-servicios-rd",
    tema: "Telecomunicaciones · INDOTEL",
    imagen: imgLegal,
    imagenAlt: "Libreta jurídica y pluma estilográfica sobre superficie de piedra",
    titulo: "Cancelar internet o telefonía en RD: tus derechos ante el proveedor e INDOTEL",
    cuerpo:
      "Una vez vencido el plazo mínimo de permanencia de tu contrato de telecomunicaciones, la prestadora no puede imponerte penalidades por cancelación ni seguir facturando tras tu solicitud formal. Pide constancia escrita o número de caso y, ante negativa, reclama ante el centro de atención al usuario de INDOTEL.",
    lista: [
      { texto: "Sin permanencia", detalle: "Cero penalidad al cancelar" },
      { texto: "Respaldo clave", detalle: "Constancia de solicitud" },
      { texto: "Ente regulador", detalle: "INDOTEL (indotel.gob.do)" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "accidente-transito-acta-policial-rd",
    tema: "Tránsito · Seguros RD",
    imagen: imgTransito,
    imagenAlt: "Documentación de seguro y llave de vehículo sobre mesa limpia",
    titulo: "Accidente leve de tránsito en RD: qué hacer para no perder cobertura del seguro",
    cuerpo:
      "Documenta la escena con fotos claras de los vehículos y matrículas, intercambia datos de cédula y póliza, y realiza el acta de tránsito correspondiente en la Casa del Conductor o destacamento de la DIGESETT dentro del plazo exigido por tu aseguradora para que la reclamación sea admitida sin objeciones.",
    lista: [
      { texto: "En el lugar", detalle: "Fotos, placa y póliza" },
      { texto: "Trámite formal", detalle: "Acta policial / Casa del Conductor" },
      { texto: "Plazo clave", detalle: "Notificar rápido a tu seguro" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "traspaso-vehiculo-dgii-rd",
    tema: "Vehículos · DGII",
    imagen: imgTransito,
    imagenAlt: "Carpeta de contratos y llave de carro sobre mesa de travertino",
    titulo: "Si vendes o compras un vehículo en RD, no descuides el descargo y traspaso en la DGII",
    cuerpo:
      "Mientras el vehículo siga figurando a tu nombre en la DGII, sigues expuesto a responsabilidad civil solidaria frente a terceros en caso de accidente. Al vender, formaliza el acto de venta legalizado y realiza el descargo en la DGII de inmediato.",
    lista: [
      { texto: "Para el vendedor", detalle: "Descargo en DGII al vender" },
      { texto: "Para el comprador", detalle: "Verificar oposiciones y multas" },
      { texto: "Riesgo evitado", detalle: "Responsabilidad civil solidaria" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
  {
    slug: "licencia-conducir-intrant-rd",
    tema: "INTRANT · Ley 63-17",
    imagen: imgTransito,
    imagenAlt: "Documentos de tránsito y bolígrafo elegante sobre escritorio",
    titulo: "Renovación de licencia de conducir en RD: revisa tus multas antes de la cita en INTRANT",
    cuerpo:
      "Antes de acudir a renovar tu licencia de conducir en el INTRANT, verifica en línea si existen multas de tránsito pendientes en la Procuraduría/DIGESETT, ya que las infracciones sin saldar bloquean la emisión. Renovar antes del vencimiento evita sanciones al circular.",
    lista: [
      { texto: "Entidad emisora", detalle: "INTRANT (intrant.gob.do)" },
      { texto: "Chequeo previo", detalle: "Multas pendientes de pago" },
      { texto: "Recomendación", detalle: "Renovar con 15 días de margen" },
    ],
    accion: {
      label: "Consultar con Lic. Ricardo",
      tab: "agentes",
      opts: { agenteId: "abogado" },
    },
  },
];

/**
 * Devuelve el aviso legal diario de República Dominicana para notificaciones
 * personales enviadas por Lic. Ricardo.
 */
export function obtenerAvisoLegalDelDiaRD(fechaReferencia) {
  const fechaStr = fechaReferencia || obtenerFechaHoyClave();
  const numDia = numeroDiaDesdeFechaStr(fechaStr);
  const idx = ((numDia % BANCO_DIARIO_ABOGADO.length) + BANCO_DIARIO_ABOGADO.length) % BANCO_DIARIO_ABOGADO.length;
  return BANCO_DIARIO_ABOGADO[idx];
}

/**
 * Devuelve las publicaciones diarias de los creadores/influencers públicos
 * (al menos 1 publicación nueva cada día por cada influencer), las cápsulas
 * legales diarias de Lic. Ricardo (RD) y las publicaciones de los negocios
 * verificados, sin datos privados del usuario.
 */
export function generarPublicacionesAgentes({
  isOwner = false,
  diasHistorial = 3,
  fechaReferencia,
} = {}) {
  const fechaHoy = fechaReferencia || obtenerFechaHoyClave();
  const totalDias = Math.max(1, Math.min(21, Number(diasHistorial) || 3));
  const postsInfluencers = [];

  for (let offset = 0; offset < totalDias; offset += 1) {
    const fechaStr = sumarDiasAFechaStr(fechaHoy, -offset);
    const numDia = numeroDiaDesdeFechaStr(fechaStr);
    const prioridadBaseDia = 1000 - offset * 10;

    // Publicación diaria de derecho dominicano por Lic. Ricardo (abogado IA personal)
    const idxAbogado =
      ((numDia % BANCO_DIARIO_ABOGADO.length) + BANCO_DIARIO_ABOGADO.length) %
      BANCO_DIARIO_ABOGADO.length;
    const postLegal = BANCO_DIARIO_ABOGADO[idxAbogado];
    if (postLegal) {
      postsInfluencers.push({
        id: `daily-abogado-${fechaStr}-${postLegal.slug}`,
        agenteId: "abogado",
        autorTipo: "agente",
        fechaPublicacion: fechaStr,
        tema: postLegal.tema,
        cadencia: formatearCadenciaDiaria(
          fechaStr,
          offset,
          HORAS_PUBLICACION_DIARIA[0]
        ),
        // Prioridad alta para que aparezca visible en la parte superior del Feed del día
        prioridad: prioridadBaseDia + 1,
        imagen: postLegal.imagen,
        imagenAlt: postLegal.imagenAlt,
        titulo: postLegal.titulo,
        cuerpo: postLegal.cuerpo,
        lista: postLegal.lista,
        accion: postLegal.accion,
      });
    }

    ORDEN_INFLUENCERS.forEach((influencerId, idx) => {
      const banco = BANCO_DIARIO_INFLUENCERS[influencerId] || [];
      if (banco.length === 0) return;

      // Índice determinista por día calendario para garantizar 1 publicación nueva diaria
      const indicePost = ((numDia % banco.length) + banco.length) % banco.length;
      const plantilla = banco[indicePost];

      // Rota el orden matutino entre los 3 creadores cada día
      const slotDelDia = (numDia + idx) % ORDEN_INFLUENCERS.length;
      const horaPublicacion =
        HORAS_PUBLICACION_DIARIA[slotDelDia + 1] || HORAS_PUBLICACION_DIARIA[1];

      const accionResuelta =
        isOwner && plantilla.ownerAccion ? plantilla.ownerAccion : plantilla.accion;

      postsInfluencers.push({
        id: `daily-${influencerId}-${fechaStr}-${plantilla.slug}`,
        influencerId,
        agenteId: influencerId,
        autorTipo: "influencer",
        fechaPublicacion: fechaStr,
        tema: plantilla.tema,
        cadencia: formatearCadenciaDiaria(fechaStr, offset, horaPublicacion),
        prioridad: prioridadBaseDia - slotDelDia,
        imagen: plantilla.imagen,
        imagenAlt: plantilla.imagenAlt,
        titulo: plantilla.titulo,
        cuerpo: plantilla.cuerpo,
        lista: plantilla.lista,
        accion: accionResuelta,
      });
    });
  }

  const postsNegocios = NEGOCIOS_LISTA.flatMap((negocio) =>
    (negocio.publicaciones || []).map((post) => ({
      ...post,
      autorTipo: "negocio",
      negocioId: negocio.id,
      // Intercala las publicaciones de negocios verificados tras las del día de hoy
      prioridad: 898 + (Number(post.prioridad) || 80),
    }))
  );

  return [...postsInfluencers, ...postsNegocios].sort((a, b) => b.prioridad - a.prioridad);
}
