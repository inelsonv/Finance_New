import React from "react";
import {
  IconoCompras,
  IconoCalendario,
  IconoViajes,
  IconoBanco,
  IconoDeseos,
  IconoRegalos,
  IconoChequeos,
} from "./NavFlatIcons.jsx";

const CUTOUT = "var(--cal-icon-cutout, var(--card))";

export function IconoAgendaCompras({ size = 14, className = "", style = {} }) {
  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, ...style }}>
      <IconoCompras active size={size} />
    </span>
  );
}

export function IconoAgendaCalendario({ size = 14, className = "", style = {} }) {
  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, ...style }}>
      <IconoCalendario active size={size} />
    </span>
  );
}

export function IconoAgendaViajes({ size = 14, className = "", style = {} }) {
  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, ...style }}>
      <IconoViajes active size={size} />
    </span>
  );
}

export function IconoAgendaBanco({ size = 14, className = "", style = {} }) {
  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, ...style }}>
      <IconoBanco active size={size} />
    </span>
  );
}

export function IconoAgendaCorazon({ size = 14, className = "", style = {} }) {
  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, ...style }}>
      <IconoDeseos active size={size} />
    </span>
  );
}

export function IconoAgendaRegalo({ size = 14, className = "", style = {} }) {
  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, ...style }}>
      <IconoRegalos active size={size} />
    </span>
  );
}

export function IconoAgendaSalud({ size = 14, className = "", style = {} }) {
  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, ...style }}>
      <IconoChequeos active size={size} />
    </span>
  );
}

export function IconoAgendaRecibo({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <path
        d="M5 3.5A1.5 1.5 0 0 1 6.5 2h11A1.5 1.5 0 0 1 19 3.5v18l-2.4-1.7-2.3 1.7L12 19.8l-2.3 1.7-2.3-1.7L5 21.5v-18Z"
        fill="currentColor"
      />
      <rect x="8.2" y="6.8" width="7.6" height="1.9" rx="0.95" fill={CUTOUT} />
      <rect x="8.2" y="10.8" width="7.6" height="1.9" rx="0.95" fill={CUTOUT} />
      <rect x="8.2" y="14.8" width="4.8" height="1.9" rx="0.95" fill={CUTOUT} />
    </svg>
  );
}

export function IconoAgendaMaletin({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <path
        d="M9 5.2A1.8 1.8 0 0 1 10.8 3.4h2.4A1.8 1.8 0 0 1 15 5.2V7H9V5.2Z"
        stroke="currentColor"
        strokeWidth="2.1"
      />
      <rect x="3" y="6.8" width="18" height="13.4" rx="2.8" fill="currentColor" />
      <rect x="3" y="11.6" width="18" height="1.6" fill={CUTOUT} />
      <rect x="10.2" y="10.8" width="3.6" height="3.2" rx="0.9" fill={CUTOUT} />
    </svg>
  );
}

export function IconoAgendaSol({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <circle cx="12" cy="12" r="4.8" fill="currentColor" />
      <path
        d="M12 2.4v2.4M12 19.2v2.4M2.4 12h2.4M19.2 12h2.4M5.2 5.2l1.7 1.7M17.1 17.1l1.7 1.7M18.8 5.2l-1.7 1.7M6.9 17.1l-1.7 1.7"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function IconoAgendaUsuarios({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <circle cx="9.2" cy="8.2" r="3.4" fill="currentColor" />
      <path d="M2.8 19.2c.5-3.4 3-5.4 6.4-5.4s5.9 2 6.4 5.4a1 1 0 0 1-1 1.1H3.8a1 1 0 0 1-1-1.1Z" fill="currentColor" />
      <circle cx="16.8" cy="9.4" r="2.6" fill="currentColor" />
      <path d="M15.4 14.3c2.7.2 4.9 1.9 5.5 4.9a.9.9 0 0 1-.9 1.1h-3.4" fill="currentColor" />
    </svg>
  );
}

export function IconoAgendaTarjeta({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <rect x="2.6" y="5" width="18.8" height="14" rx="2.8" fill="currentColor" />
      <rect x="2.6" y="9" width="18.8" height="2.4" fill={CUTOUT} />
      <rect x="5.6" y="14.2" width="5" height="2" rx="0.8" fill={CUTOUT} />
    </svg>
  );
}

export function IconoAgendaPastel({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <path d="M12 3.2c1 1.1 1.4 2 .8 2.8a1 1 0 0 1-1.6 0c-.6-.8-.2-1.7.8-2.8Z" fill="currentColor" />
      <rect x="11" y="6.8" width="2" height="3.2" rx="0.8" fill="currentColor" />
      <path d="M4.2 12.2A2.2 2.2 0 0 1 6.4 10h11.2a2.2 2.2 0 0 1 2.2 2.2V19a1.8 1.8 0 0 1-1.8 1.8H6A1.8 1.8 0 0 1 4.2 19v-6.8Z" fill="currentColor" />
      <path d="M4.2 14.2c1.6 1.2 3.2 1.2 4.8 0 1.6 1.2 3.2 1.2 4.8 0 1.6 1.2 3.2 1.2 4.8 0l1.2.6" stroke={CUTOUT} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconoAgendaBandera({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <rect x="4.5" y="3" width="2.3" height="18" rx="1.1" fill="currentColor" />
      <path d="M6.8 4h11.8a1 1 0 0 1 .8 1.6L17.2 9l2.2 3.4a1 1 0 0 1-.8 1.6H6.8V4Z" fill="currentColor" />
    </svg>
  );
}

export function IconoAgendaLlave({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <path
        d="M20.3 6.9a5.2 5.2 0 0 1-6.9 6.5l-6.1 6.1a2.1 2.1 0 0 1-3-3l6.1-6.1a5.2 5.2 0 0 1 6.5-6.9l-2.6 2.6 2.8 2.8 3.2-2Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function IconoAgendaUsuario({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <circle cx="12" cy="8" r="4" fill="currentColor" />
      <path d="M4.5 19.4c.7-3.7 3.6-5.8 7.5-5.8s6.8 2.1 7.5 5.8a1 1 0 0 1-1 1.1h-13a1 1 0 0 1-1-1.1Z" fill="currentColor" />
    </svg>
  );
}

export function IconoAgendaListaTarea({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="3.4" fill="currentColor" />
      <path d="M7.8 9.2h8.4M7.8 14.6h5.6" stroke={CUTOUT} strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

export function IconoAgendaCheck({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <circle cx="12" cy="12" r="9.2" fill="currentColor" />
      <path d="M8.2 12.2l2.6 2.6 5.2-5.4" stroke={CUTOUT} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconoAgendaDestello({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <path d="M12 2.5 14.3 9.2 21 11.5l-6.7 2.3L12 20.5l-2.3-6.7L3 11.5l6.7-2.3L12 2.5Z" fill="currentColor" />
    </svg>
  );
}

export function IconoAgendaTienda({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <path d="M4.2 4.2A1.8 1.8 0 0 1 5.9 3h12.2a1.8 1.8 0 0 1 1.7 1.2l1.2 4a2.8 2.8 0 0 1-2.7 3.6c-.9 0-1.7-.4-2.2-1-.6.6-1.4 1-2.3 1s-1.7-.4-2.3-1c-.6.6-1.4 1-2.3 1s-1.7-.4-2.3-1c-.5.6-1.3 1-2.2 1A2.8 2.8 0 0 1 3 8.2l1.2-4Z" fill="currentColor" />
      <path d="M5 12.6h14v6.8A1.6 1.6 0 0 1 17.4 21H6.6A1.6 1.6 0 0 1 5 19.4v-6.8Z" fill="currentColor" />
      <rect x="9.6" y="14.6" width="4.8" height="6.4" rx="1" fill={CUTOUT} />
    </svg>
  );
}

export function IconoAgendaAuto({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <path d="M5.4 10.6 7 6.2A2.2 2.2 0 0 1 9.1 4.8h5.8A2.2 2.2 0 0 1 17 6.2l1.6 4.4H5.4Z" fill="currentColor" />
      <rect x="3" y="10" width="18" height="7.4" rx="2.2" fill="currentColor" />
      <rect x="5.2" y="17" width="3.2" height="2.6" rx="1" fill="currentColor" />
      <rect x="15.6" y="17" width="3.2" height="2.6" rx="1" fill="currentColor" />
      <circle cx="7.2" cy="13.7" r="1.35" fill={CUTOUT} />
      <circle cx="16.8" cy="13.7" r="1.35" fill={CUTOUT} />
    </svg>
  );
}

export function IconoAgendaAlerta({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <path d="M10.4 4.1a1.9 1.9 0 0 1 3.2 0l7.7 13.3a1.9 1.9 0 0 1-1.6 2.8H4.3a1.9 1.9 0 0 1-1.6-2.8l7.7-13.3Z" fill="currentColor" />
      <rect x="11" y="9" width="2" height="5.4" rx="1" fill={CUTOUT} />
      <circle cx="12" cy="16.8" r="1.2" fill={CUTOUT} />
    </svg>
  );
}

export function IconoAgendaError({ size = 14, className = "", style = {} }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={{ flexShrink: 0, ...style }}>
      <circle cx="12" cy="12" r="9.2" fill="currentColor" />
      <path d="M9.1 9.1l5.8 5.8M14.9 9.1l-5.8 5.8" stroke={CUTOUT} strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

