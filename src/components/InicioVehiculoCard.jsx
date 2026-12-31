import React, { useMemo, useState } from "react";
import {
  CalendarCheck2,
  Car,
  ChevronLeft,
  ChevronRight,
  FileBadge,
  Plus,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { SeguroCarnetFotoModal } from "./SeguroCarnetFotoModal.jsx";

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = String(dateStr).slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : dateStr;
}

function diasHasta(fecha) {
  if (!fecha) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const target = new Date(String(fecha).slice(0, 10) + "T00:00:00");
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target - hoy) / 86400000);
}

function esActivoVehiculo(a) {
  if (!a) return false;
  if (a.tipo === "Vehículo") return true;
  const txt = `${a.nombre || ""} ${a.marca || ""} ${a.modelo || ""}`;
  return /\b(cr-?v|rav4|tucson|sportage|civic|corolla|sonata|hilux|veh[ií]culo|carro|auto|suv|jeepeta|camioneta|moto|motocicleta)\b/i.test(
    txt
  );
}

const ETIQUETA_TIPO_VEHICULO = {
  suv: "SUV / Jeepeta",
  pickup: "Camioneta / Pickup",
  sedan: "Sedán",
  hatchback: "Hatchback",
  van: "Van / Minivan",
  moto: "Motocicleta",
};

function detectarTipoVehiculo(activo) {
  const texto = [
    activo?.subtipo,
    activo?.categoriaVehiculo,
    activo?.nombre,
    activo?.marca,
    activo?.modelo,
    activo?.notas,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (
    /\b(moto|motocicleta|pasola|scooter|motor\b|vespa|ducati|kawasaki|harley|bajaj|loncin|super\s*gato|cg\s?150|cg\s?200|xr\s?150|cb\s?190)\b/i.test(
      texto
    )
  ) {
    return "moto";
  }
  if (
    /\b(pickup|pick-up|camioneta|hilux|tacoma|tundra|ranger|f-?150|frontier|navara|l200|triton|amarok|colorado|silverado|ram\s?1500|d-?max|dmax)\b/i.test(
      texto
    )
  ) {
    return "pickup";
  }
  if (
    /\b(minivan|van\b|odyssey|sienna|carnival|staria|hiace|caravan|pacifica|transporter|h-?1\b)\b/i.test(
      texto
    )
  ) {
    return "van";
  }
  if (
    /\b(suv|jeepeta|crossover|cr-?v|hr-?v|rav-?4|tucson|sportage|santa\s*fe|sorento|prado|fortuner|4runner|highlander|cx-?5|cx-?30|cx-?9|explorer|escape|bronco|montero|pajero|outlander|rogue|pathfinder|murano|x-?trail|qashqai|kicks|pilot|tiguan|touareg|jeep|wrangler|cherokee|tahoe|suburban|land\s*cruiser|vitara|jimny|duster|tracker|creta|seltos|venue|kona|corolla\s*cross|raize|x3|x5|q5|gle|glc)\b/i.test(
      texto
    )
  ) {
    return "suv";
  }
  if (
    /\b(hatchback|compacto|fit\b|jazz|swift|picanto|i10|i20|march|note\b|golf|polo|spark|demio|mazda\s*2|vitz|aqua|yaris\s*hb)\b/i.test(
      texto
    )
  ) {
    return "hatchback";
  }
  return "sedan";
}

function VehiculoSilhouetteSvg({ tipo = "suv" }) {
  if (tipo === "suv") {
    return (
      <svg viewBox="0 0 220 96" width="100%" height="74" fill="none" aria-hidden="true">
        <line x1="14" y1="84" x2="206" y2="84" stroke="var(--line)" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M68 21 L148 21" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.55" />
        <path
          d="M22 68 L22 53 C22 48 26 44 33 43 L56 40 L72 24 C76 21 82 20 89 20 L152 20 C161 20 168 24 174 33 L187 43 C194 45 198 49 198 55 L198 68 C198 71 195 73 191 73 L177 73 A16 16 0 0 0 145 73 L79 73 A16 16 0 0 0 47 73 L28 73 C24 73 22 71 22 68 Z"
          fill="currentColor"
          fillOpacity="0.09"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M64 41 L77 27 C79 25 83 24 88 24 L112 24 L112 41 Z" fill="var(--paper)" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M117 24 L149 24 C155 24 160 27 164 33 L170 41 L117 41 Z" fill="var(--paper)" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M24 51 L34 51 L32 56 L24 56 Z" fill="#c48a20" opacity="0.8" />
        <path d="M192 47 L197 49 L197 57 L192 57 Z" fill="#c94a4a" opacity="0.78" />
        <path d="M40 53 L184 53" stroke="currentColor" strokeWidth="1" opacity="0.25" />
        <circle cx="63" cy="72" r="13.5" fill="var(--card)" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="63" cy="72" r="6.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="63" cy="72" r="2" fill="currentColor" />
        <circle cx="161" cy="72" r="13.5" fill="var(--card)" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="161" cy="72" r="6.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="161" cy="72" r="2" fill="currentColor" />
      </svg>
    );
  }

  if (tipo === "pickup") {
    return (
      <svg viewBox="0 0 220 96" width="100%" height="74" fill="none" aria-hidden="true">
        <line x1="14" y1="84" x2="206" y2="84" stroke="var(--line)" strokeWidth="1.5" strokeLinecap="round" />
        <path
          d="M18 68 L18 52 C18 47 22 44 29 43 L56 41 L71 23 C75 20 80 19 86 19 L121 19 C125 19 128 22 128 26 L128 43 L195 43 C199 43 201 46 201 50 L201 68 C201 71 198 73 194 73 L179 73 A16 16 0 0 0 147 73 L75 73 A16 16 0 0 0 43 73 L24 73 C20 73 18 71 18 68 Z"
          fill="currentColor"
          fillOpacity="0.09"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M63 41 L75 25 C77 23 80 22 85 22 L122 22 L122 41 Z" fill="var(--paper)" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <line x1="96" y1="22" x2="96" y2="41" stroke="currentColor" strokeWidth="1.4" />
        <rect x="20" y="50" width="9" height="5" rx="1.5" fill="#c48a20" opacity="0.8" />
        <rect x="195" y="48" width="5" height="9" rx="1" fill="#c94a4a" opacity="0.78" />
        <circle cx="59" cy="72" r="14" fill="var(--card)" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="59" cy="72" r="6.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="59" cy="72" r="2" fill="currentColor" />
        <circle cx="163" cy="72" r="14" fill="var(--card)" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="163" cy="72" r="6.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="163" cy="72" r="2" fill="currentColor" />
      </svg>
    );
  }

  if (tipo === "moto") {
    return (
      <svg viewBox="0 0 220 96" width="100%" height="74" fill="none" aria-hidden="true">
        <line x1="24" y1="84" x2="196" y2="84" stroke="var(--line)" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="64" cy="68" r="15" fill="var(--card)" stroke="currentColor" strokeWidth="2.4" />
        <circle cx="64" cy="68" r="7" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="158" cy="68" r="15" fill="var(--card)" stroke="currentColor" strokeWidth="2.4" />
        <circle cx="158" cy="68" r="7" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.4" />
        <path d="M64 68 L83 31 L93 26" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <path
          d="M78 39 C86 33 102 33 112 41 L142 41 C154 41 164 43 172 47 L160 54 L126 54 L106 64 L88 64 L78 46 Z"
          fill="currentColor"
          fillOpacity="0.12"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M112 64 L158 68" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M126 60 L166 56" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
        <circle cx="77" cy="36" r="3.5" fill="#c48a20" opacity="0.85" />
      </svg>
    );
  }

  if (tipo === "van") {
    return (
      <svg viewBox="0 0 220 96" width="100%" height="74" fill="none" aria-hidden="true">
        <line x1="14" y1="84" x2="206" y2="84" stroke="var(--line)" strokeWidth="1.5" strokeLinecap="round" />
        <path
          d="M22 69 L22 54 C22 48 27 44 35 42 L53 23 C58 19 64 18 72 18 L184 18 C191 18 196 23 197 31 L199 68 C199 71 196 73 192 73 L177 73 A15 15 0 0 0 147 73 L77 73 A15 15 0 0 0 47 73 L28 73 C24 73 22 71 22 69 Z"
          fill="currentColor"
          fillOpacity="0.09"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M44 41 L57 24 C60 22 64 22 70 22 L98 22 L98 41 Z" fill="var(--paper)" stroke="currentColor" strokeWidth="1.5" />
        <rect x="104" y="22" width="40" height="19" rx="2" fill="var(--paper)" stroke="currentColor" strokeWidth="1.5" />
        <path d="M150 22 L183 22 C187 22 190 25 191 31 L192 41 L150 41 Z" fill="var(--paper)" stroke="currentColor" strokeWidth="1.5" />
        <rect x="24" y="51" width="9" height="5" rx="1.5" fill="#c48a20" opacity="0.8" />
        <rect x="193" y="48" width="5" height="9" rx="1" fill="#c94a4a" opacity="0.78" />
        <circle cx="62" cy="72" r="13" fill="var(--card)" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="62" cy="72" r="6" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="162" cy="72" r="13" fill="var(--card)" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="162" cy="72" r="6" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    );
  }

  if (tipo === "hatchback") {
    return (
      <svg viewBox="0 0 220 96" width="100%" height="74" fill="none" aria-hidden="true">
        <line x1="18" y1="84" x2="202" y2="84" stroke="var(--line)" strokeWidth="1.5" strokeLinecap="round" />
        <path
          d="M28 69 L28 56 C28 50 33 46 41 44 L63 42 L80 26 C85 23 91 22 99 22 L146 22 C155 22 163 27 170 37 L186 48 C190 51 192 55 192 60 L192 69 C192 71 190 73 186 73 L172 73 A15 15 0 0 0 142 73 L82 73 A15 15 0 0 0 52 73 L34 73 C30 73 28 71 28 69 Z"
          fill="currentColor"
          fillOpacity="0.09"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M71 43 L85 28 C88 26 92 26 98 26 L118 26 L118 43 Z" fill="var(--paper)" stroke="currentColor" strokeWidth="1.5" />
        <path d="M123 26 L144 26 C151 26 157 29 162 36 L167 43 L123 43 Z" fill="var(--paper)" stroke="currentColor" strokeWidth="1.5" />
        <rect x="30" y="53" width="9" height="4.5" rx="1.5" fill="#c48a20" opacity="0.8" />
        <rect x="185" y="50" width="6" height="7" rx="1.5" fill="#c94a4a" opacity="0.78" />
        <circle cx="67" cy="72" r="13" fill="var(--card)" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="67" cy="72" r="6" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="157" cy="72" r="13" fill="var(--card)" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="157" cy="72" r="6" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 220 96" width="100%" height="74" fill="none" aria-hidden="true">
      <line x1="14" y1="84" x2="206" y2="84" stroke="var(--line)" strokeWidth="1.5" strokeLinecap="round" />
      <path
        d="M20 69 L20 57 C20 51 25 47 34 45 L62 43 L83 26 C88 23 95 22 103 22 L138 22 C147 22 155 26 164 36 L174 43 L192 46 C197 48 200 52 200 57 L200 69 C200 71 197 73 193 73 L177 73 A15 15 0 0 0 147 73 L77 73 A15 15 0 0 0 47 73 L26 73 C22 73 20 71 20 69 Z"
        fill="currentColor"
        fillOpacity="0.09"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M71 43 L87 28 C91 26 95 26 102 26 L118 26 L118 43 Z" fill="var(--paper)" stroke="currentColor" strokeWidth="1.5" />
      <path d="M123 26 L138 26 C145 26 151 29 158 37 L164 43 L123 43 Z" fill="var(--paper)" stroke="currentColor" strokeWidth="1.5" />
      <rect x="22" y="54" width="10" height="4.5" rx="1.5" fill="#c48a20" opacity="0.8" />
      <rect x="193" y="50" width="6" height="6" rx="1.5" fill="#c94a4a" opacity="0.78" />
      <circle cx="62" cy="72" r="13" fill="var(--card)" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="62" cy="72" r="6" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="62" cy="72" r="2" fill="currentColor" />
      <circle cx="162" cy="72" r="13" fill="var(--card)" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="162" cy="72" r="6" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="162" cy="72" r="2" fill="currentColor" />
    </svg>
  );
}

function evaluarEstadoDocumento(item, diasAvisoDefault = 15) {
  if (!item) {
    return {
      tone: "neutral",
      status: "Sin reg.",
      tooltip: "No registrado todavía",
    };
  }
  if (item.estado === "Vencido" || item.estado === "Vencida") {
    return {
      tone: "danger",
      status: "Vencido",
      tooltip: item.fechaVencimiento ? `Venció ${formatDateDisplay(item.fechaVencimiento)}` : "Vencido",
    };
  }
  const dias = diasHasta(item.fechaVencimiento);
  const aviso = Number(item.diasAviso) || diasAvisoDefault;
  if (dias == null) {
    return {
      tone: "ok",
      status: "Vigente",
      tooltip: item.entidadName || "Vigente",
    };
  }
  if (dias < 0) {
    return {
      tone: "danger",
      status: "Vencido",
      tooltip: `Venció el ${formatDateDisplay(item.fechaVencimiento)}`,
    };
  }
  if (dias <= aviso) {
    return {
      tone: "warn",
      status: dias === 0 ? "Hoy" : `En ${dias}d`,
      tooltip: `Vence el ${formatDateDisplay(item.fechaVencimiento)}`,
    };
  }
  return {
    tone: "ok",
    status: "Vigente",
    tooltip: `Vigente hasta ${formatDateDisplay(item.fechaVencimiento)} (${dias} días)`,
  };
}

export default function InicioVehiculoCard({
  activos = [],
  seguros = [],
  renovaciones = [],
  mantenimientos = [],
  onNavigate,
}) {
  const [vehiculoIdx, setVehiculoIdx] = useState(0);
  const [carnetModalSeguro, setCarnetModalSeguro] = useState(null);

  const vehiculos = useMemo(() => {
    const todos = (activos || []).filter(esActivoVehiculo);
    const activosLista = todos.filter((v) => v.estado !== "Vendido" && v.estado !== "Descartado");
    return activosLista.length > 0 ? activosLista : todos;
  }, [activos]);

  const safeIdx = vehiculos.length > 0 ? Math.min(vehiculoIdx, vehiculos.length - 1) : 0;
  const vehiculo = vehiculos[safeIdx] || null;
  const unicoVehiculo = vehiculos.length <= 1;

  const { seguroVehiculo, marbeteDoc, inspeccionDoc, licenciaDoc, ultimoMantenimiento } = useMemo(() => {
    if (!vehiculo) {
      return {
        seguroVehiculo: null,
        marbeteDoc: null,
        inspeccionDoc: null,
        licenciaDoc: null,
        ultimoMantenimiento: null,
      };
    }

    const matchVehiculo = (item) => {
      if (item.activoId && item.activoId === vehiculo.id) return true;
      if (!item.activoId && unicoVehiculo) return true;
      if (
        item.activoNombre &&
        vehiculo.nombre &&
        item.activoNombre.toLowerCase() === vehiculo.nombre.toLowerCase()
      ) {
        return true;
      }
      return false;
    };

    const segurosCandidatos = (seguros || [])
      .filter((s) => s.tipo === "Vehículo" && s.estado !== "Cancelado" && matchVehiculo(s))
      .sort((a, b) => (b.fechaVencimiento || "").localeCompare(a.fechaVencimiento || ""));

    const renovCandidatas = (renovaciones || []).filter((r) => r.estado !== "Cancelada");

    const marbetes = renovCandidatas
      .filter((r) => (r.tipo === "Marbete" || /marbete/i.test(r.nombre || "")) && matchVehiculo(r))
      .sort((a, b) => (b.fechaVencimiento || "").localeCompare(a.fechaVencimiento || ""));

    const inspecciones = renovCandidatas
      .filter(
        (r) =>
          (r.tipo === "Inspección técnica" || /inspecci[oó]n|revista/i.test(r.nombre || "")) &&
          matchVehiculo(r)
      )
      .sort((a, b) => (b.fechaVencimiento || "").localeCompare(a.fechaVencimiento || ""));

    const licencias = renovCandidatas
      .filter((r) => r.tipo === "Licencia de conducir" || /licencia/i.test(r.nombre || ""))
      .sort((a, b) => (b.fechaVencimiento || "").localeCompare(a.fechaVencimiento || ""));

    const mants = (mantenimientos || [])
      .filter((m) => m.activoId === vehiculo.id || (!m.activoId && unicoVehiculo))
      .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));

    return {
      seguroVehiculo: segurosCandidatos[0] || null,
      marbeteDoc: marbetes[0] || null,
      inspeccionDoc: inspecciones[0] || null,
      licenciaDoc: licencias[0] || null,
      ultimoMantenimiento: mants[0] || null,
    };
  }, [vehiculo, unicoVehiculo, seguros, renovaciones, mantenimientos]);

  if (!vehiculo) {
    return (
      <section
        className="despensa-perfil-card despensa-inicio-vehiculo-card"
        aria-label="Estado de mi vehículo"
      >
        <div className="despensa-inicio-vehiculo-head">
          <div>
            <div className="despensa-tab-font despensa-perfil-kpi-title">Mi vehículo</div>
            <div className="despensa-perfil-kpi-sub">
              Control de seguro, carnet, marbete y mantenimiento
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              className="despensa-inicio-lealtad-action"
              onClick={() => onNavigate("activos")}
            >
              <Plus size={14} />
              <span>Registrar</span>
            </button>
          )}
        </div>
        <div className="despensa-inicio-lealtad-empty">
          <Car size={18} style={{ color: "var(--ink-soft)", flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
              Aún no tienes un vehículo registrado
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 2 }}>
              Registra tu vehículo en Activos para ver su silueta, estatus del seguro, marbete e inspección aquí.
            </div>
          </div>
        </div>
      </section>
    );
  }

  const tipoSilueta = detectarTipoVehiculo(vehiculo);
  const etiquetaTipo = ETIQUETA_TIPO_VEHICULO[tipoSilueta] || "Vehículo";
  const subtituloVehiculo = [
    etiquetaTipo,
    vehiculo.anio || null,
    vehiculo.identificador ? `Placa ${vehiculo.identificador}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const seguroEval = evaluarEstadoDocumento(seguroVehiculo, 15);
  const marbeteEval = evaluarEstadoDocumento(marbeteDoc, 30);

  const tercerDoc = inspeccionDoc || licenciaDoc;
  const tercerLabel = inspeccionDoc ? "Inspección" : licenciaDoc ? "Licencia" : "Inspección";
  const tercerEval = evaluarEstadoDocumento(tercerDoc, 30);

  // Mantenimiento
  const proxMantFecha = vehiculo.proximoMantenimiento || ultimoMantenimiento?.proximoFecha || "";
  const diasMant = diasHasta(proxMantFecha);
  let mantEval;
  if (proxMantFecha && diasMant != null) {
    if (diasMant < 0) {
      mantEval = {
        tone: "danger",
        status: "Atrasado",
        tooltip: `Programado para ${formatDateDisplay(proxMantFecha)}`,
      };
    } else if (diasMant <= 15) {
      mantEval = {
        tone: "warn",
        status: diasMant === 0 ? "Hoy" : `En ${diasMant}d`,
        tooltip: `Próximo mantenimiento el ${formatDateDisplay(proxMantFecha)}`,
      };
    } else {
      mantEval = {
        tone: "ok",
        status: "Al día",
        tooltip: `Próximo mantenimiento el ${formatDateDisplay(proxMantFecha)}`,
      };
    }
  } else if (ultimoMantenimiento) {
    mantEval = {
      tone: "ok",
      status: "Al día",
      tooltip: ultimoMantenimiento.fecha
        ? `Último servicio: ${formatDateDisplay(ultimoMantenimiento.fecha)}`
        : "Servicio registrado",
    };
  } else {
    mantEval = {
      tone: "neutral",
      status: "Sin prog.",
      tooltip: "Sin mantenimiento programado",
    };
  }

  const tieneFotoCarnet = Boolean(seguroVehiculo?.carnetFotoFrente || seguroVehiculo?.carnetFotoReverso);
  const SeguroIcon =
    seguroEval.tone === "ok"
      ? ShieldCheck
      : seguroEval.tone === "warn" || seguroEval.tone === "danger"
        ? ShieldAlert
        : Shield;

  const seguroValor = seguroVehiculo?.entidadName || seguroEval.status;
  const seguroSub = seguroVehiculo?.entidadName
    ? tieneFotoCarnet
      ? `${seguroEval.status} · Carnet`
      : seguroEval.status
    : tieneFotoCarnet
      ? "Ver carnet"
      : null;

  const kpiItems = [
    {
      id: "seguro",
      label: "Seguro",
      value: seguroValor,
      sub: seguroSub,
      tone: seguroEval.tone,
      icon: SeguroIcon,
      title: tieneFotoCarnet
        ? `${seguroEval.tooltip} · Toca para ver el carnet`
        : seguroEval.tooltip,
      onClick: () => {
        if (tieneFotoCarnet) setCarnetModalSeguro(seguroVehiculo);
        else if (onNavigate) onNavigate("seguros");
      },
    },
    {
      id: "marbete",
      label: "Marbete",
      value: marbeteEval.status,
      sub: marbeteDoc?.fechaVencimiento ? formatDateDisplay(marbeteDoc.fechaVencimiento) : null,
      tone: marbeteEval.tone,
      icon: FileBadge,
      title: marbeteEval.tooltip,
      onClick: () => onNavigate && onNavigate("renovaciones"),
    },
    {
      id: "inspeccion",
      label: tercerLabel,
      value: tercerEval.status,
      sub: tercerDoc?.fechaVencimiento ? formatDateDisplay(tercerDoc.fechaVencimiento) : null,
      tone: tercerEval.tone,
      icon: CalendarCheck2,
      title: tercerEval.tooltip,
      onClick: () => onNavigate && onNavigate("renovaciones"),
    },
    {
      id: "mantenimiento",
      label: "Servicio",
      value: mantEval.status,
      sub: proxMantFecha ? formatDateDisplay(proxMantFecha) : null,
      tone: mantEval.tone,
      icon: Wrench,
      title: mantEval.tooltip,
      onClick: () => onNavigate && onNavigate("mantenimientos"),
    },
  ];

  return (
    <section
      className="despensa-perfil-card despensa-inicio-vehiculo-card"
      aria-label={`Estado del vehículo ${vehiculo.nombre}`}
    >
      <div className="despensa-inicio-vehiculo-head">
        <div className="despensa-inicio-lealtad-title-wrap">
          <div className="despensa-tab-font despensa-perfil-kpi-title">
            {vehiculo.nombre}
          </div>
          <div className="despensa-perfil-kpi-sub">{subtituloVehiculo}</div>
        </div>

        <div className="despensa-inicio-vehiculo-actions">
          {vehiculos.length > 1 && (
            <div className="despensa-inicio-vehiculo-switcher">
              <button
                type="button"
                className="despensa-inicio-lealtad-action"
                onClick={() => setVehiculoIdx((i) => (i > 0 ? i - 1 : vehiculos.length - 1))}
                aria-label="Vehículo anterior"
                style={{ padding: "5px 6px" }}
              >
                <ChevronLeft size={14} />
              </button>
              <span className="despensa-mono" style={{ fontSize: 11.5, color: "var(--ink-soft)", padding: "0 3px" }}>
                {safeIdx + 1}/{vehiculos.length}
              </span>
              <button
                type="button"
                className="despensa-inicio-lealtad-action"
                onClick={() => setVehiculoIdx((i) => (i + 1) % vehiculos.length)}
                aria-label="Siguiente vehículo"
                style={{ padding: "5px 6px" }}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}
          {onNavigate && (
            <button
              type="button"
              className="despensa-inicio-lealtad-action"
              onClick={() => onNavigate("activos")}
            >
              <span>Ver activo</span>
              <ChevronRight size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="despensa-inicio-vehiculo-body">
        <div className="despensa-inicio-vehiculo-stage">
          <div className="despensa-inicio-vehiculo-svg-wrap">
            <VehiculoSilhouetteSvg tipo={tipoSilueta} />
          </div>
        </div>

        <div className="despensa-inicio-vehiculo-row" role="list">
          {kpiItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="listitem"
                className={`despensa-inicio-vehiculo-tile is-${item.tone}`}
                onClick={item.onClick}
                title={item.title}
              >
                <span className={`despensa-inicio-vehiculo-icon is-${item.tone}`} aria-hidden="true">
                  <Icon size={20} strokeWidth={2.1} />
                </span>
                <span className="despensa-inicio-vehiculo-tile-label">{item.label}</span>
                <span className="despensa-inicio-vehiculo-tile-val">{item.value}</span>
                {item.sub && (
                  <span className="despensa-mono despensa-inicio-vehiculo-tile-sub">
                    {item.sub}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {carnetModalSeguro && (
        <SeguroCarnetFotoModal
          seguro={carnetModalSeguro}
          onClose={() => setCarnetModalSeguro(null)}
        />
      )}
    </section>
  );
}
