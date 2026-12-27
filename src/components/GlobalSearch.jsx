import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Search,
  X,
  ChevronLeft,
  Package,
  Landmark,
  Banknote,
  CreditCard,
  Ticket,
  Zap,
  Vault,
  Car,
  Shield,
  Calendar,
  ClipboardList,
  PiggyBank,
  Briefcase,
  Compass,
  Stethoscope,
  BookUser,
  BadgeCheck,
  UtensilsCrossed,
  User,
  Sparkles,
  Clock,
} from "lucide-react";
import { esMicrocreditoPrestamo, tituloPrestamo } from "../lib/endeudamiento";
import { NEGOCIOS_LISTA } from "../lib/negociosConfig";
import { INFLUENCERS_LISTA } from "../lib/influencersConfig";
import { EMPLEADOS_AGENTES } from "../lib/agentesConfig";
import UserAvatar from "./UserAvatar.jsx";

const RECENT_SEARCHES_KEY = "smart-finance-recent-searches-v1";

function normalizar(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function leerRecientes() {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function guardarRecientes(lista) {
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(lista.slice(0, 8)));
  } catch {
    // ignore storage quota errors
  }
}

const MODULOS = [
  { nombre: "Inicio", tab: "inicio", keywords: "feed publicaciones" },
  { nombre: "Mi perfil e indicadores", tab: "perfil", keywords: "kpi indicadores usuario" },
  { nombre: "Categoría de gasto", tab: "presupuesto-categoria-gasto" },
  { nombre: "Presupuesto", tab: "presupuesto-mensual", keywords: "quincena mensual gastos" },
  { nombre: "Editor de flujo", tab: "presupuesto-flujo", keywords: "ruta flujo" },
  { nombre: "Estrategia de deudas", tab: "estrategia-deudas", keywords: "estrategia pagos" },
  { nombre: "Checklist de pagos", tab: "checklist-pagos", keywords: "pagar pendientes" },
  { nombre: "Movimientos", tab: "movimientos", keywords: "transacciones gastos ingresos" },
  { nombre: "Calendario", tab: "calendario", keywords: "reservas agenda eventos citas" },
  { nombre: "Wallet", tab: "wallet", keywords: "billetera tarjetas seguros membresias" },
  { nombre: "Cuentas", tab: "cuentas" },
  { nombre: "Ahorro", tab: "ahorro", keywords: "metas" },
  { nombre: "Inversión", tab: "inversion" },
  { nombre: "Ingresos", tab: "ingresos", keywords: "salario cobro" },
  { nombre: "Préstamos", tab: "prestamos", keywords: "deudas cuotas" },
  { nombre: "Tarjetas", tab: "tarjetas", keywords: "credito" },
  { nombre: "Membresías", tab: "membresias", keywords: "suscripciones" },
  { nombre: "Contratos", tab: "contratos", keywords: "servicios" },
  { nombre: "Activos", tab: "activos", keywords: "vehiculos propiedades" },
  { nombre: "Seguros", tab: "seguros" },
  { nombre: "Catálogo", tab: "catalogo" },
  { nombre: "Órdenes de compra", tab: "ordenes-compra" },
  { nombre: "Entidades", tab: "entidades", keywords: "bancos" },
  { nombre: "Contactos", tab: "contactos" },
  { nombre: "Salud y Chequeos", tab: "salud", keywords: "medicos citas" },
  { nombre: "Salud y Hábitos", tab: "habitos", keywords: "racha rutina" },
  { nombre: "Asistentes privados", tab: "agentes", keywords: "agentes sofia lucas mateo" },
  { nombre: "Configuración", tab: "configuracion", keywords: "modo oscuro ajustes" },
  { nombre: "Registrar compra (factura)", tab: "escanear-factura" },
];

const GRUPO_ORDEN = {
  negocio: 0,
  creador: 1,
  asistente: 2,
  modulo: 3,
  registro: 4,
};

function FbResultAvatar({ item }) {
  const [imgErr, setImgErr] = useState(false);

  if (item.isCurrentUser) {
    return (
      <span className="despensa-fbsearch-avatar-wrap">
        <UserAvatar size={44} alt={item.nombre} />
      </span>
    );
  }

  if (item.avatar && !imgErr) {
    return (
      <span className={`despensa-fbsearch-avatar-wrap${item.hasRing ? " has-ring" : ""}`}>
        <img
          src={item.avatar}
          alt={item.nombre}
          width={44}
          height={44}
          referrerPolicy="no-referrer"
          onError={() => setImgErr(true)}
          className={`despensa-fbsearch-avatar${item.grupo === "negocio" ? " is-business" : ""}`}
        />
      </span>
    );
  }

  const Icon = item.icon || Compass;
  return (
    <span className="despensa-fbsearch-icon-circle" aria-hidden="true">
      <Icon size={19} />
    </span>
  );
}

export default function GlobalSearch({
  products,
  entidades,
  contactos = [],
  prestamos,
  tarjetas,
  membresias,
  contratos,
  cuentas,
  activos,
  seguros,
  eventos,
  ordenesCompra,
  metasAhorro,
  fuentesIngreso,
  saludMedicos = [],
  saludControles = [],
  saludIndicadores = [],
  userProfile = null,
  onNavigate,
  onOpenBusinessProfile,
  onOpenAgentProfile,
  onOpenChange,
  isOwner = false,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [recientesKeys, setRecientesKeys] = useState(() => leerRecientes());
  const inputRef = useRef(null);

  useEffect(() => {
    onOpenChange && onOpenChange(open);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return undefined;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    const onKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const indice = useMemo(() => {
    const items = [];

    // 1. Negocios y restaurantes (perfil + platos del menú)
    for (const neg of NEGOCIOS_LISTA) {
      const platosTexto = (neg.menu || [])
        .map((m) => `${m.nombre} ${m.categoria}`)
        .join(" ");
      items.push({
        key: `neg-${neg.id}`,
        grupo: "negocio",
        accionTipo: "negocio",
        negocioId: neg.id,
        nombre: neg.nombre,
        subtitulo: [neg.categoria, neg.ubicacion].filter(Boolean).join(" · "),
        keywords: `${neg.handle || ""} ${neg.categoria || ""} ${neg.subcategoria || ""} ${neg.ubicacion || ""} ${neg.descripcion || ""} restaurante comida cena brunch reservar menu ${platosTexto}`,
        avatar: neg.fotoPerfil,
        verificado: true,
        hasRing: true,
        sugerido: true,
        icon: UtensilsCrossed,
      });

      for (const plato of neg.menu || []) {
        items.push({
          key: `plato-${neg.id}-${plato.id}`,
          grupo: "negocio",
          accionTipo: "negocio",
          negocioId: neg.id,
          negocioOpts: { tabInicial: "menu" },
          nombre: plato.nombre,
          subtitulo: `Menú de ${neg.nombre} · RD$${Number(plato.precio || 0).toLocaleString("es")}`,
          keywords: `${neg.nombre} ${plato.categoria} ${plato.descripcion || ""} restaurante menu`,
          avatar: plato.imagen || neg.fotoPerfil,
          verificado: false,
          hasRing: false,
          icon: UtensilsCrossed,
        });
      }
    }

    // 2. Creadores / Influencers públicos
    for (const cr of INFLUENCERS_LISTA) {
      const temasTexto = (cr.temas || []).map((t) => `${t.titulo} ${t.detalle}`).join(" ");
      items.push({
        key: `cr-${cr.id}`,
        grupo: "creador",
        accionTipo: "creador",
        creadorId: cr.id,
        nombre: cr.nombre,
        subtitulo: [cr.cargo, cr.seguidores ? `${cr.seguidores} seguidores` : cr.handle]
          .filter(Boolean)
          .join(" · "),
        keywords: `${cr.handle || ""} ${cr.cargo || ""} ${cr.especialidad || ""} ${cr.descripcion || ""} influencer creador perfil usuario ${temasTexto}`,
        avatar: cr.avatar,
        verificado: Boolean(cr.verificado),
        hasRing: true,
        sugerido: true,
        icon: Sparkles,
      });
    }

    // Perfil del usuario actual
    if (userProfile) {
      const nombreUsuario =
        userProfile.displayName || userProfile.email?.split("@")[0] || "Mi perfil";
      items.push({
        key: "mi-perfil-usuario",
        grupo: "creador",
        accionTipo: "tab",
        tab: "perfil",
        nombre: nombreUsuario,
        subtitulo: "Tu perfil · Indicadores",
        keywords: `usuario perfil cuenta avatar ${userProfile.email || ""}`,
        avatar: userProfile.photoURL || null,
        isCurrentUser: true,
        icon: User,
      });
    }

    // 3. Asistentes privados (Sofía, Lucas, Mateo)
    const listaAsistentes = [
      EMPLEADOS_AGENTES["asistente-personal"],
      EMPLEADOS_AGENTES.financiero,
    ];
    if (isOwner) listaAsistentes.push(EMPLEADOS_AGENTES.compras);
    for (const ag of listaAsistentes) {
      items.push({
        key: `ag-${ag.id}`,
        grupo: "asistente",
        accionTipo: "asistente",
        agenteId: ag.id,
        tab: "agentes",
        nombre: ag.nombreCorto,
        subtitulo: `Asistente privado · ${ag.cargo}`,
        keywords: `${ag.handle || ""} ${ag.nombre || ""} ${ag.rol || ""} agente asistente privado`,
        avatar: ag.avatar,
        icon: User,
      });
    }

    // 4. Módulos y opciones de la app
    const modulosFiltrados = MODULOS.filter((m) => {
      if (!isOwner) {
        if (["catalogo", "ordenes-compra", "escanear-factura", "compras"].includes(m.tab)) {
          return false;
        }
      }
      return true;
    });
    for (const m of modulosFiltrados) {
      items.push({
        key: `mod-${m.tab}-${m.nombre}`,
        grupo: "modulo",
        accionTipo: "tab",
        id: null,
        icon: Compass,
        nombre: m.nombre,
        subtitulo: "Sección de la app",
        keywords: m.keywords || "",
        tab: m.tab,
      });
    }
    if (isOwner) {
      items.push({
        key: "mod-compras",
        grupo: "modulo",
        accionTipo: "tab",
        id: null,
        icon: Compass,
        nombre: "Compras y Despensa",
        subtitulo: "Sección de la app",
        keywords: "tienda supermercado despensa",
        tab: "compras",
      });
      for (const p of products || []) {
        items.push({
          key: `prod-${p.id}`,
          grupo: "registro",
          accionTipo: "tab",
          id: p.id,
          icon: Package,
          nombre: p.name,
          subtitulo: ["Catálogo", p.category].filter(Boolean).join(" · "),
          tab: "catalogo",
        });
      }
      for (const o of ordenesCompra || []) {
        items.push({
          key: `ord-${o.id}`,
          grupo: "registro",
          accionTipo: "tab",
          id: o.id,
          icon: ClipboardList,
          nombre: o.folio,
          subtitulo: ["Orden de compra", o.estado].filter(Boolean).join(" · "),
          tab: "ordenes-compra",
        });
      }
    }

    // 5. Registros personales
    for (const e of entidades || []) {
      items.push({
        key: `ent-${e.docId}`,
        grupo: "registro",
        accionTipo: "tab",
        id: e.docId,
        icon: Landmark,
        nombre: e.name,
        subtitulo: ["Entidad", e.type].filter(Boolean).join(" · "),
        tab: "entidades",
      });
    }
    for (const c of contactos || []) {
      items.push({
        key: `con-${c.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: c.id,
        icon: BookUser,
        nombre: c.nombre,
        subtitulo: [c.especialidad || "Contacto", c.organizacion, c.telefono]
          .filter(Boolean)
          .join(" · "),
        tab: "contactos",
      });
    }
    for (const p of prestamos || []) {
      const esMicro = esMicrocreditoPrestamo(p);
      items.push({
        key: `prest-${p.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: p.id,
        icon: Banknote,
        nombre: tituloPrestamo(p, { incluirPrefijo: false }),
        subtitulo: esMicro
          ? p.montoAprobado
            ? `Microcrédito · RD$${Number(p.montoAprobado).toLocaleString("es")}`
            : "Microcrédito"
          : ["Préstamo", p.tipo].filter(Boolean).join(" · "),
        tab: "prestamos",
      });
    }
    for (const t of tarjetas || []) {
      items.push({
        key: `tar-${t.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: t.id,
        icon: CreditCard,
        nombre: t.nombre,
        subtitulo: ["Tarjeta", t.entidadName].filter(Boolean).join(" · "),
        tab: "tarjetas",
      });
    }
    for (const m of membresias || []) {
      items.push({
        key: `mem-${m.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: m.id,
        icon: Ticket,
        nombre: m.nombre,
        subtitulo: ["Membresía", m.entidadName].filter(Boolean).join(" · "),
        tab: "membresias",
      });
    }
    for (const c of contratos || []) {
      items.push({
        key: `ctr-${c.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: c.id,
        icon: Zap,
        nombre: c.nombre,
        subtitulo: ["Contrato", c.tipo].filter(Boolean).join(" · "),
        tab: "contratos",
      });
    }
    for (const c of cuentas || []) {
      items.push({
        key: `cta-${c.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: c.id,
        icon: Vault,
        nombre: c.nombre,
        subtitulo: [c.tipo || "Cuenta", c.entidadName].filter(Boolean).join(" · "),
        tab: "cuentas",
      });
    }
    for (const a of activos || []) {
      items.push({
        key: `act-${a.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: a.id,
        icon: Car,
        nombre: a.nombre,
        subtitulo: ["Activo", a.tipo].filter(Boolean).join(" · "),
        tab: "activos",
      });
    }
    for (const s of seguros || []) {
      items.push({
        key: `seg-${s.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: s.id,
        icon: Shield,
        nombre: s.nombre,
        subtitulo: ["Seguro", s.tipo].filter(Boolean).join(" · "),
        tab: "seguros",
      });
    }
    for (const e of eventos || []) {
      items.push({
        key: `evt-${e.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: e.id,
        icon: Calendar,
        nombre: e.titulo,
        subtitulo: ["Evento", e.tipo].filter(Boolean).join(" · "),
        tab: "calendario",
      });
    }
    for (const m of metasAhorro || []) {
      items.push({
        key: `meta-${m.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: m.id,
        icon: PiggyBank,
        nombre: m.nombre,
        subtitulo: ["Meta de ahorro", m.tipoMeta].filter(Boolean).join(" · "),
        tab: "ahorro",
      });
    }
    for (const f of fuentesIngreso || []) {
      items.push({
        key: `ing-${f.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: f.id,
        icon: Briefcase,
        nombre: f.nombre,
        subtitulo: ["Ingreso", f.frecuencia].filter(Boolean).join(" · "),
        tab: "ingresos",
      });
    }
    for (const med of saludMedicos || []) {
      items.push({
        key: `med-${med.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: med.id,
        icon: Stethoscope,
        nombre: med.nombre,
        subtitulo: [med.especialidad || "Médico", med.centro].filter(Boolean).join(" · "),
        tab: "salud",
      });
    }
    for (const c of saludControles || []) {
      items.push({
        key: `ctrl-${c.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: c.id,
        icon: Stethoscope,
        nombre: c.titulo,
        subtitulo: [c.area, c.especialidad, c.medicoNombre].filter(Boolean).join(" · "),
        tab: "salud",
      });
    }
    for (const ind of saludIndicadores || []) {
      items.push({
        key: `ind-${ind.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: ind.id,
        icon: Stethoscope,
        nombre: ind.nombre,
        subtitulo: `${ind.valorSecundario != null ? `${ind.valor}/${ind.valorSecundario}` : ind.valor} ${ind.unidad || ""}`.trim(),
        tab: "salud",
      });
    }

    return items;
  }, [
    products,
    entidades,
    contactos,
    prestamos,
    tarjetas,
    membresias,
    contratos,
    cuentas,
    activos,
    seguros,
    eventos,
    ordenesCompra,
    metasAhorro,
    fuentesIngreso,
    saludMedicos,
    saludControles,
    saludIndicadores,
    userProfile,
    isOwner,
  ]);

  const indicePorKey = useMemo(() => {
    const map = new Map();
    for (const it of indice) map.set(it.key, it);
    return map;
  }, [indice]);

  const recientesItems = useMemo(
    () => recientesKeys.map((k) => indicePorKey.get(k)).filter(Boolean),
    [recientesKeys, indicePorKey]
  );

  const sugeridosItems = useMemo(() => {
    const recSet = new Set(recientesItems.map((i) => i.key));
    return indice.filter((it) => it.sugerido && !recSet.has(it.key));
  }, [indice, recientesItems]);

  const resultados = useMemo(() => {
    const q = normalizar(query.trim());
    if (q.length < 1) return [];

    return indice
      .filter((it) => {
        const enNombre = normalizar(it.nombre).includes(q);
        const enSub = normalizar(it.subtitulo).includes(q);
        const enKw = normalizar(it.keywords).includes(q);
        return enNombre || enSub || enKw;
      })
      .sort((a, b) => {
        const aStarts = normalizar(a.nombre).startsWith(q) ? 0 : 1;
        const bStarts = normalizar(b.nombre).startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return (GRUPO_ORDEN[a.grupo] ?? 9) - (GRUPO_ORDEN[b.grupo] ?? 9);
      })
      .slice(0, 24);
  }, [query, indice]);

  const registrarReciente = (key) => {
    if (!key) return;
    setRecientesKeys((prev) => {
      const next = [key, ...prev.filter((k) => k !== key)].slice(0, 8);
      guardarRecientes(next);
      return next;
    });
  };

  const quitarReciente = (e, key) => {
    e.stopPropagation();
    setRecientesKeys((prev) => {
      const next = prev.filter((k) => k !== key);
      guardarRecientes(next);
      return next;
    });
  };

  const limpiarRecientes = () => {
    setRecientesKeys([]);
    guardarRecientes([]);
  };

  const seleccionarResultado = (item) => {
    registrarReciente(item.key);
    setOpen(false);
    if (item.accionTipo === "negocio" && onOpenBusinessProfile) {
      onOpenBusinessProfile(item.negocioId, item.negocioOpts || {});
      return;
    }
    if (item.accionTipo === "creador" && onOpenAgentProfile) {
      onOpenAgentProfile(item.creadorId);
      return;
    }
    if (item.accionTipo === "asistente") {
      onNavigate?.("agentes");
      return;
    }
    onNavigate?.(item.tab, item.id);
  };

  const hayQuery = query.trim().length >= 1;

  const renderRow = (item, { removable = false } = {}) => (
    <div key={item.key} className="despensa-fbsearch-row-wrap">
      <button
        type="button"
        className="despensa-fbsearch-row"
        onClick={() => seleccionarResultado(item)}
      >
        <FbResultAvatar item={item} />
        <div className="despensa-fbsearch-row-copy">
          <div className="despensa-fbsearch-row-name">
            <span>{item.nombre}</span>
            {item.verificado && (
              <BadgeCheck
                size={15}
                className="despensa-feed-verified-icon"
                aria-hidden="true"
              />
            )}
          </div>
          {item.subtitulo && (
            <div className="despensa-fbsearch-row-sub">{item.subtitulo}</div>
          )}
        </div>
      </button>
      {removable && (
        <button
          type="button"
          className="despensa-fbsearch-row-remove"
          onClick={(e) => quitarReciente(e, item.key)}
          aria-label={`Quitar ${item.nombre} de recientes`}
          title="Quitar"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );

  const overlay =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            className="despensa-fbsearch-overlay"
            role="dialog"
            aria-modal="true"
            aria-label="Buscador"
            onClick={() => setOpen(false)}
          >
            <div
              className="despensa-fbsearch-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Barra superior estilo Facebook */}
              <header className="despensa-fbsearch-header">
                <button
                  type="button"
                  className="despensa-fbsearch-back"
                  onClick={() => setOpen(false)}
                  aria-label="Cerrar buscador"
                >
                  <ChevronLeft size={24} strokeWidth={2.2} />
                </button>

                <div className="despensa-fbsearch-input-wrap">
                  <input
                    ref={inputRef}
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && resultados.length > 0) {
                        e.preventDefault();
                        seleccionarResultado(resultados[0]);
                      }
                    }}
                    placeholder="Buscar en Smart Finance"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck="false"
                    className="despensa-fbsearch-input"
                  />
                  {query.length > 0 && (
                    <button
                      type="button"
                      className="despensa-fbsearch-clear"
                      onClick={() => {
                        setQuery("");
                        inputRef.current?.focus();
                      }}
                      aria-label="Limpiar búsqueda"
                    >
                      <X size={13} strokeWidth={2.8} />
                    </button>
                  )}
                </div>
              </header>

              {/* Lista de resultados */}
              <div className="despensa-fbsearch-body">
                {hayQuery ? (
                  resultados.length === 0 ? (
                    <div className="despensa-fbsearch-empty">
                      Sin resultados para &ldquo;{query.trim()}&rdquo;
                    </div>
                  ) : (
                    <div className="despensa-fbsearch-list">
                      {resultados.map((item) => renderRow(item))}
                    </div>
                  )
                ) : (
                  <>
                    {recientesItems.length > 0 && (
                      <section className="despensa-fbsearch-section">
                        <div className="despensa-fbsearch-section-head">
                          <span className="despensa-fbsearch-section-title">
                            <Clock size={14} aria-hidden="true" />
                            <span>Recientes</span>
                          </span>
                          <button
                            type="button"
                            className="despensa-fbsearch-section-action"
                            onClick={limpiarRecientes}
                          >
                            Borrar todo
                          </button>
                        </div>
                        <div className="despensa-fbsearch-list">
                          {recientesItems.map((item) =>
                            renderRow(item, { removable: true })
                          )}
                        </div>
                      </section>
                    )}

                    {sugeridosItems.length > 0 && (
                      <section className="despensa-fbsearch-section">
                        <div className="despensa-fbsearch-section-head">
                          <span className="despensa-fbsearch-section-title">
                            <span>Sugeridos</span>
                          </span>
                        </div>
                        <div className="despensa-fbsearch-list">
                          {sugeridosItems.map((item) => renderRow(item))}
                        </div>
                      </section>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Buscar restaurantes, creadores u opciones"
        aria-label="Abrir buscador"
        className="despensa-fbsearch-trigger"
      >
        <Search size={16} />
      </button>
      {overlay}
    </>
  );
}
