import imgElNidoPerfil from "../assets/images/el_nido_perfil_logo_1798375822356.jpg";
import imgElNidoPortada from "../assets/images/el_nido_portada_local_1798375825196.jpg";
import imgElNidoCena from "../assets/images/el_nido_post_cena_1798375826074.jpg";
import imgElNidoBrunch from "../assets/images/el_nido_post_brunch_1798375825999.jpg";
import imgElNidoLubina from "../assets/images/el_nido_menu_plato_fuerte_1798375826105.jpg";
import imgElNidoPostre from "../assets/images/el_nido_menu_postre_1798375825728.jpg";

export const RESERVAS_NEGOCIOS_KEY = "smart-finance-reservas-negocios-v1";

export const NEGOCIOS_PERFILES = {
  "el-nido": {
    id: "el-nido",
    tipo: "negocio",
    nombre: "El Nido",
    nombreCorto: "El Nido",
    handle: "@elnido.bistro",
    categoria: "Restaurante",
    subcategoria: "Cocina de autor y brasa",
    ubicacion: "Piantini, Santo Domingo",
    direccion: "Calle Gustavo Mejía Ricart #48, Piantini",
    horario: "Mar – Dom · 11:30 a. m. – 11:00 p. m.",
    telefono: "(809) 555-0194",
    ticketPromedio: 1850,
    descripcion:
      "Cocina contemporánea a la brasa con ingredientes locales de temporada, terraza al aire libre y coctelería de autor para cenas tranquilas o brunch de fin de semana.",
    fotoPerfil: imgElNidoPerfil,
    fotoPortada: imgElNidoPortada,
    iniciales: "EN",
    colorAcento: "var(--amber)",
    colorFondo: "var(--amber-bg)",
    zonas: ["Salón principal", "Terraza", "Barra del chef"],
    horariosDisponibles: ["12:30", "13:30", "19:00", "19:30", "20:00", "20:30", "21:00"],
    menu: [
      {
        id: "en-lubina",
        categoria: "Platos fuertes",
        nombre: "Lubina a la brasa con hierbas",
        descripcion: "Filete sellado en carbón de encino sobre puré cremoso de coliflor asada y broccolini.",
        precio: 1450,
        destacado: true,
        imagen: imgElNidoLubina,
      },
      {
        id: "en-postre-maracuya",
        categoria: "Postres",
        nombre: "Tarta tibia de cacao y chinola",
        descripcion: "Masa sablé de cacao dominicano, crema caramelizada de maracuyá, coco tostado y frutos rojos.",
        precio: 580,
        destacado: true,
        imagen: imgElNidoPostre,
      },
      {
        id: "en-tosta-brunch",
        categoria: "Brunch",
        nombre: "Tosta de masa madre y aguacate",
        descripcion: "Pan artesanal tostado, aguacate triturado con limón, huevos pochados y aceite de chile suave.",
        precio: 740,
        destacado: true,
        imagen: imgElNidoBrunch,
      },
      {
        id: "en-yuca-trufada",
        categoria: "Entradas",
        nombre: "Crujientes de yuca trufada",
        descripcion: "Bastones dorados de yuca con parmesano añejo, perejil fresco y alioli de ajo rostizado.",
        precio: 520,
        destacado: false,
      },
      {
        id: "en-carpaccio-res",
        categoria: "Entradas",
        nombre: "Carpaccio de res ahumada",
        descripcion: "Láminas finas con alcaparras crocantes, rúcula orgánica y vinagreta de cítricos.",
        precio: 690,
        destacado: false,
      },
      {
        id: "en-pesca-compartir",
        categoria: "Platos fuertes",
        nombre: "Pesca entera a la leña (para dos)",
        descripcion: "Pescado del día asado con limones caramelizados, hierbas de huerta y pan de masa madre.",
        precio: 2450,
        destacado: true,
        imagen: imgElNidoCena,
      },
      {
        id: "en-costilla-glaseada",
        categoria: "Platos fuertes",
        nombre: "Costilla braseada 12 horas",
        descripcion: "Glaseada en reducción de tamarindo y café, servida con puré rústico de plátano maduro.",
        precio: 1620,
        destacado: false,
      },
      {
        id: "en-coctel-nido",
        categoria: "Bebidas",
        nombre: "Nido Old Fashioned",
        descripcion: "Ron añejo dominicano infusionado en roble, piel de naranja ahumada y bitter artesanal.",
        precio: 560,
        destacado: false,
      },
      {
        id: "en-mocktail-citrico",
        categoria: "Bebidas",
        nombre: "Spritz botánico sin alcohol",
        descripcion: "Infusión fría de toronja rosada, romero fresco y agua mineral con gas.",
        precio: 360,
        destacado: false,
      },
      {
        id: "en-latte-especialidad",
        categoria: "Bebidas",
        nombre: "Latte de origen local",
        descripcion: "Espresso doble de grano cosechado en Constanza con leche texturizada.",
        precio: 290,
        destacado: false,
      },
    ],
    publicaciones: [
      {
        id: "negocio-elnido-cena-brasa",
        autorTipo: "negocio",
        negocioId: "el-nido",
        tema: "Restaurante · Cena a la brasa",
        cadencia: "Recomendado",
        prioridad: 98,
        imagen: imgElNidoCena,
        imagenAlt: "Mesa de cena para dos en El Nido con pescado a la brasa, yuca trufada y cócteles",
        titulo: "Cena a la brasa para dos: reserva tu mesa y planifica tu salida",
        cuerpo:
          "Esta semana abrimos nuestra pesca entera a la leña acompañada de crujientes de yuca trufada y coctelería de la casa. Puedes revisar el menú completo, estimar tu consumo antes de ir y apartar tu monto directamente en tu presupuesto.",
        lista: [
          { texto: "Ticket promedio estimado", detalle: "$1,850 / persona" },
          { texto: "Zonas disponibles", detalle: "Salón, Terraza y Barra" },
          { texto: "Horario nocturno", detalle: "7:00 p. m. – 11:00 p. m." },
        ],
        accionNegocio: { label: "Reservar mesa", negocioId: "el-nido", abrirReserva: true },
      },
      {
        id: "negocio-elnido-brunch-terraza",
        autorTipo: "negocio",
        negocioId: "el-nido",
        tema: "Restaurante · Brunch de fin de semana",
        cadencia: "Sáb y Dom",
        prioridad: 86,
        imagen: imgElNidoBrunch,
        imagenAlt: "Brunch en terraza soleada de El Nido con tosta de aguacate, frutas frescas y café latte",
        titulo: "Nuevo brunch de sábado y domingo en nuestra terraza",
        cuerpo:
          "Pan de masa madre recién horneado, frutas de temporada y café de especialidad en un ambiente tranquilo al aire libre. Explora la carta y selecciona tus platos favoritos para calcular tu presupuesto desde la app.",
        lista: [
          { texto: "Horario de brunch", detalle: "11:30 a. m. – 3:00 p. m." },
          { texto: "Platos desde", detalle: "$520" },
          { texto: "Reserva anticipada", detalle: "Sin cargo" },
        ],
        accionNegocio: { label: "Ver menú", negocioId: "el-nido", tabInicial: "menu" },
      },
    ],
  },
};

export const NEGOCIOS_LISTA = Object.values(NEGOCIOS_PERFILES);

export function leerReservasNegocios() {
  try {
    const raw = localStorage.getItem(RESERVAS_NEGOCIOS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function guardarReservasNegocios(lista) {
  try {
    localStorage.setItem(RESERVAS_NEGOCIOS_KEY, JSON.stringify((lista || []).slice(0, 80)));
  } catch {}
}

export const NEGOCIO_CUENTAS_ACCESO = {
  elnido: {
    negocioId: "el-nido",
    usuario: "elnido",
    email: "elnido@negocio.smartfinance.app",
    nombre: "El Nido",
  },
  "elnido@negocio.smartfinance.app": {
    negocioId: "el-nido",
    usuario: "elnido",
    email: "elnido@negocio.smartfinance.app",
    nombre: "El Nido",
  },
};

export function resolverCuentaNegocioPorInput(rawInput) {
  const key = String(rawInput || "").trim().toLowerCase();
  if (!key) return null;
  return NEGOCIO_CUENTAS_ACCESO[key] || null;
}

export function resolverNegocioDeAuthUser(user) {
  const email = String(user?.email || "").trim().toLowerCase();
  if (!email) return null;
  const cuenta = NEGOCIO_CUENTAS_ACCESO[email];
  return cuenta ? cuenta.negocioId : null;
}

export const MENU_OVERRIDES_NEGOCIO_PREFIX = "smart-finance-negocio-menu-v1-";
export const PUBS_NEGOCIO_PREFIX = "smart-finance-negocio-pubs-v1-";

export function leerMenuOverridesNegocio(negocioId) {
  try {
    const raw = localStorage.getItem(`${MENU_OVERRIDES_NEGOCIO_PREFIX}${negocioId}`);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") {
      return {
        availability: parsed.availability && typeof parsed.availability === "object" ? parsed.availability : {},
        priceOverrides: parsed.priceOverrides && typeof parsed.priceOverrides === "object" ? parsed.priceOverrides : {},
        customDishes: Array.isArray(parsed.customDishes) ? parsed.customDishes : [],
      };
    }
  } catch {}
  return { availability: {}, priceOverrides: {}, customDishes: [] };
}

export function guardarMenuOverridesNegocio(negocioId, overrides) {
  try {
    localStorage.setItem(
      `${MENU_OVERRIDES_NEGOCIO_PREFIX}${negocioId}`,
      JSON.stringify({
        availability: overrides?.availability || {},
        priceOverrides: overrides?.priceOverrides || {},
        customDishes: Array.isArray(overrides?.customDishes) ? overrides.customDishes : [],
      })
    );
  } catch {}
}

export function leerPublicacionesNegocio(negocioId) {
  try {
    const raw = localStorage.getItem(`${PUBS_NEGOCIO_PREFIX}${negocioId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {}
  return [];
}

export function guardarPublicacionesNegocio(negocioId, publicaciones) {
  try {
    localStorage.setItem(
      `${PUBS_NEGOCIO_PREFIX}${negocioId}`,
      JSON.stringify((publicaciones || []).slice(0, 20))
    );
  } catch {}
}

export function aplicarMenuOverrides(menuBase = [], menuOverrides = null) {
  const availability = menuOverrides?.availability || {};
  const priceOverrides = menuOverrides?.priceOverrides || {};
  const customDishes = Array.isArray(menuOverrides?.customDishes) ? menuOverrides.customDishes : [];

  const baseMapped = (menuBase || []).map((item) => ({
    ...item,
    precio:
      typeof priceOverrides[item.id] === "number" && Number.isFinite(priceOverrides[item.id])
        ? priceOverrides[item.id]
        : item.precio,
    disponible: availability[item.id] === undefined ? true : Boolean(availability[item.id]),
    esPersonalizado: false,
  }));

  const customMapped = customDishes.map((item) => ({
    ...item,
    disponible: item.disponible === undefined ? true : Boolean(item.disponible),
    esPersonalizado: true,
  }));

  return [...customMapped, ...baseMapped];
}
