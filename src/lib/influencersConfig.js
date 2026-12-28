import portraitValeria from "../assets/images/avatar_valeria_cruz_1798382299855.jpg";
import portraitAndres from "../assets/images/avatar_andres_morales_1798382300886.jpg";
import portraitCamila from "../assets/images/avatar_camila_reyes_1798382301144.jpg";

/**
 * Creadores e influencers públicos que publican contenido educativo y general
 * en el Feed de Inicio. Son completamente independientes de los asistentes
 * privados (Sofía, Lucas y Mateo) encargados de las notificaciones personales.
 */
export const INFLUENCERS_PERFILES = {
  "valeria-cruz": {
    id: "valeria-cruz",
    tipo: "influencer",
    nombre: "Valeria Cruz",
    nombreCorto: "Valeria Cruz",
    handle: "@valeriacfinanzas",
    cargo: "Educadora financiera",
    especialidad: "Ahorro, fondo de emergencia y crédito",
    seguidores: "18.4k",
    verificado: true,
    descripcion:
      "Comparto guías claras sobre ahorro práctico, fondo de emergencia y uso inteligente de tarjetas de crédito para la vida cotidiana. Contenido general y educativo, sin jerga complicada.",
    frecuenciaPublicacion:
      "Publica todos los días al menos una guía práctica sobre finanzas personales, hábitos de ahorro y uso inteligente del crédito.",
    temas: [
      {
        titulo: "Ahorro automático",
        detalle: "Métodos simples para separar un porcentaje fijo desde el día de cobro",
      },
      {
        titulo: "Fondo de emergencia",
        detalle: "Cómo construir tranquilidad financiera paso a paso",
      },
      {
        titulo: "Uso inteligente del crédito",
        detalle: "Reglas prácticas para evitar intereses y aprovechar beneficios",
      },
    ],
    avatar: portraitValeria,
    iniciales: "VC",
    colorAcento: "var(--sage)",
    colorFondo: "var(--sage-bg)",
  },
  "andres-morales": {
    id: "andres-morales",
    tipo: "influencer",
    nombre: "Andrés Morales",
    nombreCorto: "Andrés Morales",
    handle: "@andresencalma",
    cargo: "Creador de hábitos y productividad",
    especialidad: "Organización semanal y bienestar",
    seguidores: "12.9k",
    verificado: true,
    descripcion:
      "Escribo sobre rutinas realistas, micro-hábitos sostenibles y orden semanal para vivir con menos estrés y más claridad al tomar decisiones.",
    frecuenciaPublicacion:
      "Comparte una publicación diaria con herramientas prácticas para mantener consistencia en tus hábitos, enfoque y organización.",
    temas: [
      {
        titulo: "Rituales semanales",
        detalle: "Cómo planificar la semana en 10 minutos sin agobios",
      },
      {
        titulo: "Micro-hábitos diarios",
        detalle: "Pequeñas acciones de 2 minutos que sostienen el progreso",
      },
      {
        titulo: "Claridad y enfoque",
        detalle: "Menos fricción mental para cumplir lo importante",
      },
    ],
    avatar: portraitAndres,
    iniciales: "AM",
    colorAcento: "var(--amber)",
    colorFondo: "var(--amber-bg)",
  },
  "camila-reyes": {
    id: "camila-reyes",
    tipo: "influencer",
    nombre: "Camila Reyes",
    nombreCorto: "Camila Reyes",
    handle: "@camilahogar",
    cargo: "Creadora de consumo inteligente",
    especialidad: "Hogar, supermercado y presupuesto",
    seguidores: "9.6k",
    verificado: true,
    descripcion:
      "Comparto ideas prácticas para hacer compras más inteligentes, organizar la despensa y aprovechar mejor el presupuesto mensual del hogar sin perder calidad.",
    frecuenciaPublicacion:
      "Publica a diario consejos prácticos de ahorro en supermercado, organización del hogar y consumo consciente.",
    temas: [
      {
        titulo: "Compras sin impulsos",
        detalle: "Listas inteligentes y comparación por precio unitario",
      },
      {
        titulo: "Despensa organizada",
        detalle: "Cómo evitar duplicados y reducir desperdicio en casa",
      },
      {
        titulo: "Presupuesto del hogar",
        detalle: "Trucos cotidianos para estirar cada quincena",
      },
    ],
    avatar: portraitCamila,
    iniciales: "CR",
    colorAcento: "var(--sage)",
    colorFondo: "var(--sage-bg)",
  },
};

export const INFLUENCERS_LISTA = [
  INFLUENCERS_PERFILES["valeria-cruz"],
  INFLUENCERS_PERFILES["andres-morales"],
  INFLUENCERS_PERFILES["camila-reyes"],
];
