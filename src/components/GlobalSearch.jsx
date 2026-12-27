import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  X,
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
} from "lucide-react";
import { esMicrocreditoPrestamo, tituloPrestamo } from "../lib/endeudamiento";
import { NEGOCIOS_LISTA } from "../lib/negociosConfig";
import { INFLUENCERS_LISTA } from "../lib/influencersConfig";
import { EMPLEADOS_AGENTES } from "../lib/agentesConfig";

function normalizar(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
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

const GRUPO_TITULO = {
  negocio: "Restaurantes y negocios",
  creador: "Creadores y perfiles",
  asistente: "Asistentes privados",
  modulo: "Opciones y módulos",
  registro: "Tus registros",
};

function ResultAvatar({ item }) {
  const [imgErr, setImgErr] = useState(false);

  if (item.avatar && !imgErr) {
    return (
      <img
        src={item.avatar}
        alt={item.nombre}
        width={34}
        height={34}
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        style={{
          width: 34,
          height: 34,
          borderRadius: item.grupo === "negocio" ? 10 : "50%",
          objectFit: "cover",
          objectPosition: item.grupo === "negocio" ? "center center" : "center 20%",
          border: "1px solid var(--line)",
          flexShrink: 0,
          display: "block",
          background: "var(--paper)",
        }}
      />
    );
  }

  const Icon = item.icon || Compass;
  return (
    <div
      style={{
        width: 34,
        height: 34,
        borderRadius: item.grupo === "negocio" ? 10 : "50%",
        background: "var(--sage-bg)",
        color: "var(--sage)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <Icon size={15} />
    </div>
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
  const ref = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    onOpenChange && onOpenChange(open);
  }, [open, onOpenChange]);

  useEffect(() => {
    const onClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  useEffect(() => {
    if (open && inputRef.current) inputRef.current.focus();
    if (!open) setQuery("");
  }, [open]);

  // Sugerencias rápidas de perfiles y negocios al abrir el buscador vacío
  const perfilesDestacados = useMemo(() => {
    const lista = [];
    for (const neg of NEGOCIOS_LISTA) {
      lista.push({
        key: `negocio-${neg.id}`,
        grupo: "negocio",
        accionTipo: "negocio",
        negocioId: neg.id,
        nombre: neg.nombre,
        tipo: neg.categoria,
        subtitulo: [neg.subcategoria, neg.ubicacion].filter(Boolean).join(" · "),
        avatar: neg.fotoPerfil,
        verificado: true,
        icon: UtensilsCrossed,
      });
    }
    for (const cr of INFLUENCERS_LISTA) {
      lista.push({
        key: `creador-${cr.id}`,
        grupo: "creador",
        accionTipo: "creador",
        creadorId: cr.id,
        nombre: cr.nombre,
        tipo: cr.cargo,
        subtitulo: cr.handle,
        avatar: cr.avatar,
        verificado: Boolean(cr.verificado),
        icon: Sparkles,
      });
    }
    return lista;
  }, []);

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
        tipo: neg.categoria || "Negocio",
        subtitulo: [neg.subcategoria, neg.ubicacion].filter(Boolean).join(" · "),
        keywords: `${neg.handle || ""} ${neg.categoria || ""} ${neg.subcategoria || ""} ${neg.ubicacion || ""} ${neg.descripcion || ""} restaurante comida cena brunch reservar menu ${platosTexto}`,
        avatar: neg.fotoPerfil,
        verificado: true,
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
          tipo: `Menú de ${neg.nombre}`,
          subtitulo: `${plato.categoria} · RD$${Number(plato.precio || 0).toLocaleString("es")}`,
          keywords: `${neg.nombre} ${plato.categoria} ${plato.descripcion || ""} restaurante menu`,
          avatar: plato.imagen || neg.fotoPerfil,
          verificado: false,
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
        tipo: "Creador",
        subtitulo: `${cr.cargo} · ${cr.handle}`,
        keywords: `${cr.handle || ""} ${cr.cargo || ""} ${cr.especialidad || ""} ${cr.descripcion || ""} influencer creador perfil usuario ${temasTexto}`,
        avatar: cr.avatar,
        verificado: Boolean(cr.verificado),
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
        tipo: "Tu perfil",
        subtitulo: userProfile.email || "Indicadores y cuenta",
        keywords: `usuario perfil cuenta ${userProfile.email || ""}`,
        avatar: userProfile.photoURL || null,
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
        tipo: "Asistente privado",
        subtitulo: ag.cargo,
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
        tipo: "Opción",
        icon: Compass,
        nombre: m.nombre,
        subtitulo: null,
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
        tipo: "Opción",
        icon: Compass,
        nombre: "Compras y Despensa",
        subtitulo: null,
        keywords: "tienda supermercado despensa",
        tab: "compras",
      });
      for (const p of products || []) {
        items.push({
          key: `prod-${p.id}`,
          grupo: "registro",
          accionTipo: "tab",
          id: p.id,
          tipo: "Catálogo",
          icon: Package,
          nombre: p.name,
          subtitulo: p.category,
          tab: "catalogo",
        });
      }
      for (const o of ordenesCompra || []) {
        items.push({
          key: `ord-${o.id}`,
          grupo: "registro",
          accionTipo: "tab",
          id: o.id,
          tipo: "Orden de compra",
          icon: ClipboardList,
          nombre: o.folio,
          subtitulo: o.estado,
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
        tipo: "Entidad",
        icon: Landmark,
        nombre: e.name,
        subtitulo: e.type,
        tab: "entidades",
      });
    }
    for (const c of contactos || []) {
      items.push({
        key: `con-${c.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: c.id,
        tipo: "Contacto",
        icon: BookUser,
        nombre: c.nombre,
        subtitulo: [c.especialidad, c.organizacion, c.telefono].filter(Boolean).join(" · "),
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
        tipo: esMicro ? "Microcrédito" : "Préstamo",
        icon: Banknote,
        nombre: tituloPrestamo(p, { incluirPrefijo: false }),
        subtitulo: esMicro
          ? p.montoAprobado
            ? `Pago único · RD$${Number(p.montoAprobado).toLocaleString("es")}`
            : "Pago único"
          : p.tipo,
        tab: "prestamos",
      });
    }
    for (const t of tarjetas || []) {
      items.push({
        key: `tar-${t.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: t.id,
        tipo: "Tarjeta",
        icon: CreditCard,
        nombre: t.nombre,
        subtitulo: t.entidadName,
        tab: "tarjetas",
      });
    }
    for (const m of membresias || []) {
      items.push({
        key: `mem-${m.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: m.id,
        tipo: "Membresía",
        icon: Ticket,
        nombre: m.nombre,
        subtitulo: m.entidadName,
        tab: "membresias",
      });
    }
    for (const c of contratos || []) {
      items.push({
        key: `ctr-${c.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: c.id,
        tipo: "Contrato",
        icon: Zap,
        nombre: c.nombre,
        subtitulo: c.tipo,
        tab: "contratos",
      });
    }
    for (const c of cuentas || []) {
      items.push({
        key: `cta-${c.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: c.id,
        tipo: "Cuenta",
        icon: Vault,
        nombre: c.nombre,
        subtitulo: [c.tipo, c.entidadName].filter(Boolean).join(" · "),
        tab: "cuentas",
      });
    }
    for (const a of activos || []) {
      items.push({
        key: `act-${a.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: a.id,
        tipo: "Activo",
        icon: Car,
        nombre: a.nombre,
        subtitulo: a.tipo,
        tab: "activos",
      });
    }
    for (const s of seguros || []) {
      items.push({
        key: `seg-${s.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: s.id,
        tipo: "Seguro",
        icon: Shield,
        nombre: s.nombre,
        subtitulo: s.tipo,
        tab: "seguros",
      });
    }
    for (const e of eventos || []) {
      items.push({
        key: `evt-${e.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: e.id,
        tipo: "Evento",
        icon: Calendar,
        nombre: e.titulo,
        subtitulo: e.tipo,
        tab: "calendario",
      });
    }
    for (const m of metasAhorro || []) {
      items.push({
        key: `meta-${m.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: m.id,
        tipo: "Meta de ahorro",
        icon: PiggyBank,
        nombre: m.nombre,
        subtitulo: m.tipoMeta,
        tab: "ahorro",
      });
    }
    for (const f of fuentesIngreso || []) {
      items.push({
        key: `ing-${f.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: f.id,
        tipo: "Ingreso",
        icon: Briefcase,
        nombre: f.nombre,
        subtitulo: f.frecuencia,
        tab: "ingresos",
      });
    }
    for (const med of saludMedicos || []) {
      items.push({
        key: `med-${med.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: med.id,
        tipo: "Médico",
        icon: Stethoscope,
        nombre: med.nombre,
        subtitulo: [med.especialidad, med.centro].filter(Boolean).join(" · "),
        tab: "salud",
      });
    }
    for (const c of saludControles || []) {
      items.push({
        key: `ctrl-${c.id}`,
        grupo: "registro",
        accionTipo: "tab",
        id: c.id,
        tipo: "Control de salud",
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
        tipo: "Indicador de salud",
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

  const resultadosAgrupados = useMemo(() => {
    const q = normalizar(query.trim());
    if (q.length < 1) return [];

    const coincidencias = indice
      .filter((it) => {
        const enNombre = normalizar(it.nombre).includes(q);
        const enSub = normalizar(it.subtitulo).includes(q);
        const enTipo = normalizar(it.tipo).includes(q);
        const enKw = normalizar(it.keywords).includes(q);
        return enNombre || enSub || enTipo || enKw;
      })
      .sort((a, b) => {
        const aStarts = normalizar(a.nombre).startsWith(q) ? 0 : 1;
        const bStarts = normalizar(b.nombre).startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return (GRUPO_ORDEN[a.grupo] ?? 9) - (GRUPO_ORDEN[b.grupo] ?? 9);
      })
      .slice(0, 24);

    const mapa = new Map();
    for (const item of coincidencias) {
      if (!mapa.has(item.grupo)) mapa.set(item.grupo, []);
      mapa.get(item.grupo).push(item);
    }

    return Array.from(mapa.entries())
      .sort(([gA], [gB]) => (GRUPO_ORDEN[gA] ?? 9) - (GRUPO_ORDEN[gB] ?? 9))
      .map(([grupo, items]) => ({
        grupo,
        titulo: GRUPO_TITULO[grupo] || "Resultados",
        items,
      }));
  }, [query, indice]);

  const seleccionarResultado = (item) => {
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

  const renderFila = (item, idx) => (
    <button
      key={item.key || idx}
      type="button"
      onClick={() => seleccionarResultado(item)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        width: "100%",
        minHeight: 48,
        padding: "8px 12px",
        background: "transparent",
        border: "none",
        borderTop: idx === 0 ? "none" : "1px solid var(--line-soft)",
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      <ResultAvatar item={item} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 5,
            fontSize: 13,
            fontWeight: 600,
            color: "var(--ink)",
          }}
        >
          <span
            style={{
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {item.nombre}
          </span>
          {item.verificado && (
            <BadgeCheck
              size={14}
              className="despensa-feed-verified-icon"
              style={{ flexShrink: 0 }}
              aria-hidden="true"
            />
          )}
        </div>
        <div
          style={{
            fontSize: 11,
            color: "var(--ink-soft)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {item.tipo}
          {item.subtitulo && <> · {item.subtitulo}</>}
        </div>
      </div>
    </button>
  );

  const hayQuery = query.trim().length >= 1;

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          height: 32,
          width: open ? "min(340px, 85vw)" : 32,
          borderRadius: 20,
          border: "1px solid var(--line)",
          background: "var(--card)",
          overflow: "hidden",
          transition: "width 0.22s ease",
          boxShadow: open ? "0 4px 14px rgba(0,0,0,0.18)" : "none",
        }}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          title="Buscar restaurantes, creadores u opciones"
          aria-label="Abrir buscador"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 32,
            height: 32,
            flexShrink: 0,
            border: "none",
            background: "transparent",
            color: open ? "var(--sage)" : "var(--ink-soft)",
            cursor: "pointer",
          }}
        >
          <Search size={15} />
        </button>
        {open && (
          <>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false);
              }}
              placeholder="Restaurantes, creadores, opciones…"
              style={{
                flex: 1,
                minWidth: 0,
                border: "none",
                background: "transparent",
                color: "var(--ink)",
                fontSize: 13,
                padding: "0 6px 0 0",
                outline: "none",
              }}
            />
            <button
              type="button"
              onClick={() => (query ? setQuery("") : setOpen(false))}
              aria-label={query ? "Limpiar búsqueda" : "Cerrar buscador"}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 26,
                height: 26,
                marginRight: 3,
                background: "transparent",
                border: "none",
                color: "var(--ink-soft)",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              <X size={13} />
            </button>
          </>
        )}
      </div>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            right: 0,
            width: "min(350px, calc(100vw - 24px))",
            maxHeight: 440,
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 14,
            boxShadow: "0 12px 32px rgba(0,0,0,0.28)",
            zIndex: 60,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <div style={{ overflowY: "auto" }}>
            {!hayQuery ? (
              <div>
                <div
                  style={{
                    padding: "10px 12px 6px",
                    fontSize: 11,
                    fontWeight: 700,
                    color: "var(--ink-soft)",
                    letterSpacing: "0.02em",
                  }}
                >
                  Explorar restaurantes y creadores
                </div>
                {perfilesDestacados.map((item, idx) => renderFila(item, idx))}
              </div>
            ) : resultadosAgrupados.length === 0 ? (
              <div
                style={{
                  padding: "18px 14px",
                  fontSize: 12.5,
                  color: "var(--ink-soft)",
                  textAlign: "center",
                }}
              >
                Sin resultados para &ldquo;{query}&rdquo;.
              </div>
            ) : (
              resultadosAgrupados.map((seccion, sIdx) => (
                <div
                  key={seccion.grupo}
                  style={{
                    borderTop: sIdx === 0 ? "none" : "1px solid var(--line)",
                  }}
                >
                  <div
                    style={{
                      padding: "9px 12px 5px",
                      fontSize: 11,
                      fontWeight: 700,
                      color: "var(--ink-soft)",
                      background: "var(--paper)",
                    }}
                  >
                    {seccion.titulo}
                  </div>
                  {seccion.items.map((item, idx) => renderFila(item, idx))}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
