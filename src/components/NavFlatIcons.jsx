import React from "react";

const CUTOUT = "var(--nav-icon-cutout, var(--card))";

export function IconoInicio({ active = false, size = 22, strokeWidth = 2 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M3.2 10.6L11.2 3.7a1.25 1.25 0 0 1 1.6 0l8 6.9a1 1 0 0 1 .35.76V19.3A1.7 1.7 0 0 1 19.45 21h-4.7v-5.6a1.1 1.1 0 0 0-1.1-1.1h-3.3a1.1 1.1 0 0 0-1.1 1.1V21h-4.7a1.7 1.7 0 0 1-1.7-1.7v-7.94a1 1 0 0 1 .35-.76Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M3.5 10.5L12 3.5l8.5 7v8.7a1.3 1.3 0 0 1-1.3 1.3H4.8a1.3 1.3 0 0 1-1.3-1.3v-8.7Z" />
      <path d="M9.5 20.5v-6.2h5v6.2" />
    </svg>
  );
}

export function IconoMovimientos({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="3" y="4" width="18" height="16" rx="3.5" fill="currentColor" />
        <path
          d="M7.2 9.4h9.6m0 0-2.2-2.2m2.2 2.2-2.2 2.2M16.8 14.6H7.2m0 0 2.2-2.2m-2.2 2.2 2.2 2.2"
          stroke={CUTOUT}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M4.5 8.5h15m0 0-3.2-3.2m3.2 3.2-3.2 3.2M19.5 15.5h-15m0 0 3.2-3.2m-3.2 3.2 3.2 3.2" />
    </svg>
  );
}

export function IconoCompras({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M5.2 3.8h13.6l1.9 4.8A2.9 2.9 0 0 1 14.9 8.6A2.9 2.9 0 0 1 9.1 8.6A2.9 2.9 0 0 1 3.3 8.6L5.2 3.8Z"
          fill="currentColor"
        />
        <path
          d="M4.6 12.1h14.8v6.8a1.7 1.7 0 0 1-1.7 1.7H6.3a1.7 1.7 0 0 1-1.7-1.7v-6.8Z"
          fill="currentColor"
        />
        <path
          d="M9.7 20.6v-4.9a1.1 1.1 0 0 1 1.1-1.1h2.4a1.1 1.1 0 0 1 1.1 1.1v4.9H9.7Z"
          fill={CUTOUT}
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M3.6 8.8 5.3 4.2h13.4l1.7 4.6" />
      <path d="M3.6 8.8A2.8 2.8 0 0 0 9.2 8.8A2.8 2.8 0 0 0 14.8 8.8A2.8 2.8 0 0 0 20.4 8.8" />
      <path d="M5 11.6V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7.4" />
      <path d="M9.7 20.5v-5a1.1 1.1 0 0 1 1.1-1.1h2.4a1.1 1.1 0 0 1 1.1 1.1v5" />
    </svg>
  );
}

export function IconoCalendario({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="3" y="5" width="18" height="16" rx="3" fill="currentColor" />
        <rect x="7.2" y="2.5" width="2.2" height="4.2" rx="1.1" fill="currentColor" />
        <rect x="14.6" y="2.5" width="2.2" height="4.2" rx="1.1" fill="currentColor" />
        <rect x="3" y="9.2" width="18" height="1.6" fill={CUTOUT} />
        <rect x="7" y="13" width="3" height="2.6" rx="0.7" fill={CUTOUT} />
        <rect x="14" y="13" width="3" height="2.6" rx="0.7" fill={CUTOUT} />
        <rect x="7" y="17" width="3" height="2.4" rx="0.7" fill={CUTOUT} />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M8 2.8v3.6M16 2.8v3.6M3.5 9.8h17" />
    </svg>
  );
}

export function IconoGastos({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="3" y="4" width="18" height="16" rx="3.5" fill="currentColor" />
        <path
          d="M6.8 9.2l3.8 3.8 2.7-2.7 3.9 3.9M14.2 14.2h3v-3"
          stroke={CUTOUT}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M3.5 7.5l6.2 6.2 3.8-3.8 7 7" />
      <path d="M15.5 16.9h5v-5" />
    </svg>
  );
}

export function IconoChecklist({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" fill="currentColor" />
        <path
          d="M8.2 12.2l2.6 2.7 5.2-5.4"
          stroke={CUTOUT}
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="3.8" y="3.8" width="16.4" height="16.4" rx="3" />
      <path d="M8.5 12.2l2.4 2.5 4.8-5" />
    </svg>
  );
}

export function IconoFinanzas({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <circle cx="9.2" cy="9.2" r="5.7" fill="currentColor" />
        <circle cx="15.2" cy="15.2" r="5.7" fill="currentColor" stroke={CUTOUT} strokeWidth="1.7" />
        <path d="M15.2 12.7v5M13.6 14.3h3.2" stroke={CUTOUT} strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="9.2" cy="9.2" r="5.3" />
      <path d="M14.7 10.1A5.3 5.3 0 1 1 10.1 14.7" />
      <path d="M9.2 6.8v4.8" />
    </svg>
  );
}

export function IconoPresupuesto({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M4.5 5.2h13.8a1.5 1.5 0 0 1 0 3H5.4c-.5 0-.9-.4-.9-.9V5.2Z"
          fill="currentColor"
        />
        <rect x="3.2" y="7" width="17.6" height="13" rx="3" fill="currentColor" />
        <rect x="14.5" y="11.4" width="6.3" height="4.2" rx="1.6" fill={CUTOUT} />
        <circle cx="16.8" cy="13.5" r="1.1" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M18.5 7.5V5.6a1.6 1.6 0 0 0-1.6-1.6H5.6A2.1 2.1 0 0 0 3.5 6.1v11.8A2.1 2.1 0 0 0 5.6 20h12.8a1.8 1.8 0 0 0 1.8-1.8v-8.9a1.8 1.8 0 0 0-1.8-1.8H5.6A2.1 2.1 0 0 1 3.5 5.6" />
      <path d="M16 13.5h4.2" />
    </svg>
  );
}

export function IconoDeudas({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="2.8" y="5.5" width="18.4" height="13" rx="3" fill="currentColor" />
        <circle cx="12" cy="12" r="2.8" fill={CUTOUT} />
        <circle cx="6.6" cy="12" r="1.15" fill={CUTOUT} />
        <circle cx="17.4" cy="12" r="1.15" fill={CUTOUT} />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="3" y="6" width="18" height="12" rx="2.5" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6.5 12h.01M17.5 12h.01" />
    </svg>
  );
}

export function IconoSalud({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M12 20.5s-7.8-4.7-9-9.7C2.1 7 4.7 4 8.1 4c1.9 0 3.3 1 3.9 2.2C12.6 5 14 4 15.9 4c3.4 0 6 3 5.1 6.8-1.2 5-9 9.7-9 9.7Z"
          fill="currentColor"
        />
        <path
          d="M6.8 12h2.4l1.4-2.8 2.4 5.2 1.4-2.4h2.8"
          stroke={CUTOUT}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M12 20.2s-7.4-4.5-8.5-9.2C2.6 7.4 5 4.5 8.2 4.5c1.8 0 3.1.9 3.8 2.1.7-1.2 2-2.1 3.8-2.1 3.2 0 5.6 2.9 4.7 6.5-1.1 4.7-8.5 9.2-8.5 9.2Z" />
      <path d="M7 12h2.5l1.3-2.5 2.2 4.6 1.3-2.1H17" />
    </svg>
  );
}

export function IconoRegalos({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="3" y="7.8" width="18" height="4.2" rx="1.4" fill="currentColor" />
        <path d="M4.5 12h15v6.8a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V12Z" fill="currentColor" />
        <rect x="11" y="7.8" width="2" height="13" fill={CUTOUT} />
        <path
          d="M12 7.8H8.6a2.1 2.1 0 1 1 0-4.2c2.1 0 3.4 4.2 3.4 4.2Zm0 0h3.4a2.1 2.1 0 1 0 0-4.2C13.3 3.6 12 7.8 12 7.8Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="3.5" y="8" width="17" height="4" rx="1" />
      <path d="M5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7M12 8v12.5" />
      <path d="M12 8H8.8a2 2 0 1 1 0-4c2 0 3.2 4 3.2 4Zm0 0h3.2a2 2 0 1 0 0-4C13.2 4 12 8 12 8Z" />
    </svg>
  );
}

export function IconoViajes({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M21 15.2v-1.8l-7.2-4.4V4.4a1.8 1.8 0 1 0-3.6 0V9L3 13.4v1.8l7.2-2.2v4.6l-2.4 1.6v1.4l4.2-1.1 4.2 1.1v-1.4l-2.4-1.6V13l7.2 2.2Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M20.5 15v-1.6l-7-4.3V4.6a1.5 1.5 0 1 0-3 0v4.5l-7 4.3V15l7-2.1v4.4l-2.1 1.4v1.3l3.6-1 3.6 1v-1.3l-2.1-1.4v-4.4l7 2.1Z" />
    </svg>
  );
}

export function IconoPatrimonio({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M5.4 10.2 7 6a2 2 0 0 1 1.88-1.3h6.24A2 2 0 0 1 17 6l1.6 4.2H5.4ZM3.2 11.4A2 2 0 0 1 5.2 9.8h13.6a2 2 0 0 1 2 2v5.4a1.3 1.3 0 0 1-1.3 1.3h-1.6a1.3 1.3 0 0 1-1.3-1.3V16H7.4v1.2a1.3 1.3 0 0 1-1.3 1.3H4.5a1.3 1.3 0 0 1-1.3-1.3v-5.8Z"
          fill="currentColor"
        />
        <circle cx="7.3" cy="13.2" r="1.3" fill={CUTOUT} />
        <circle cx="16.7" cy="13.2" r="1.3" fill={CUTOUT} />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M5 10.5 6.8 6a1.8 1.8 0 0 1 1.7-1.2h7A1.8 1.8 0 0 1 17.2 6l1.8 4.5" />
      <rect x="3.2" y="10.5" width="17.6" height="6.3" rx="1.8" />
      <path d="M6.8 13.7h.01M17.2 13.7h.01M5.5 16.8v1.7M18.5 16.8v1.7" />
    </svg>
  );
}

export function IconoDirectorio({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="4.5" y="3" width="15.5" height="18" rx="2.8" fill="currentColor" />
        <path d="M3 7.5h2.2M3 12h2.2M3 16.5h2.2" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
        <circle cx="12.5" cy="9.6" r="2.2" fill={CUTOUT} />
        <path d="M8.6 16.2c.6-2 2.1-3 3.9-3s3.3 1 3.9 3" stroke={CUTOUT} strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="4.8" y="3.5" width="15" height="17" rx="2.4" />
      <path d="M3 8h2M3 12h2M3 16h2" />
      <circle cx="12.4" cy="9.8" r="2.1" />
      <path d="M8.8 16.3a3.8 3.8 0 0 1 7.2 0" />
    </svg>
  );
}

export function IconoAgentes({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="5.5" y="5.5" width="13" height="13" rx="3" fill="currentColor" />
        <rect x="9.3" y="9.3" width="5.4" height="5.4" rx="1.2" fill={CUTOUT} />
        <path
          d="M9.5 2.8v2.7M14.5 2.8v2.7M9.5 18.5v2.7M14.5 18.5v2.7M2.8 9.5h2.7M2.8 14.5h2.7M18.5 9.5h2.7M18.5 14.5h2.7"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="5.8" y="5.8" width="12.4" height="12.4" rx="2.4" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="0.8" />
      <path d="M9.5 3v2.8M14.5 3v2.8M9.5 18.2V21M14.5 18.2V21M3 9.5h2.8M3 14.5h2.8M18.2 9.5H21M18.2 14.5H21" />
    </svg>
  );
}

export function IconoCampana({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M18.2 9.3a6.2 6.2 0 1 0-12.4 0c0 4.5-1.6 6.2-2.3 6.9a.85.85 0 0 0 .6 1.45h15.8a.85.85 0 0 0 .6-1.45c-.7-.7-2.3-2.4-2.3-6.9Z"
          fill="currentColor"
        />
        <path d="M9.4 19a2.7 2.7 0 0 0 5.2 0H9.4Z" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M18 9.3a6 6 0 0 0-12 0c0 4.8-1.9 6.5-2.5 7.1h17c-.6-.6-2.5-2.3-2.5-7.1Z" />
      <path d="M9.8 19.3a2.3 2.3 0 0 0 4.4 0" />
    </svg>
  );
}

export function IconoDeseos({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M12 20.5s-7.8-4.7-9-9.7C2.1 7 4.7 4 8.1 4c1.9 0 3.3 1 3.9 2.2C12.6 5 14 4 15.9 4c3.4 0 6 3 5.1 6.8-1.2 5-9 9.7-9 9.7Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M12 20.2s-7.4-4.5-8.5-9.2C2.6 7.4 5 4.5 8.2 4.5c1.8 0 3.1.9 3.8 2.1.7-1.2 2-2.1 3.8-2.1 3.2 0 5.6 2.9 4.7 6.5-1.1 4.7-8.5 9.2-8.5 9.2Z" />
    </svg>
  );
}

export function IconoBanco({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path d="M12 3.2 3.2 8.2a.8.8 0 0 0 .4 1.5h16.8a.8.8 0 0 0 .4-1.5L12 3.2Z" fill="currentColor" />
        <rect x="5" y="10.8" width="2.5" height="6.8" rx="0.7" fill="currentColor" />
        <rect x="10.75" y="10.8" width="2.5" height="6.8" rx="0.7" fill="currentColor" />
        <rect x="16.5" y="10.8" width="2.5" height="6.8" rx="0.7" fill="currentColor" />
        <rect x="3" y="18.6" width="18" height="2.4" rx="1.1" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M3.5 9.5 12 4l8.5 5.5H3.5ZM6 10v8M10 10v8M14 10v8M18 10v8M3.5 19.5h17" />
    </svg>
  );
}

export function IconoObjetivo({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <circle cx="12" cy="12" r="9" fill="currentColor" />
        <circle cx="12" cy="12" r="5.5" fill={CUTOUT} />
        <circle cx="12" cy="12" r="2.7" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.8" />
      <circle cx="12" cy="12" r="1.4" />
    </svg>
  );
}

export function IconoWallet({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="3" y="5.5" width="18" height="13.5" rx="3" fill="currentColor" />
        <rect x="3" y="9.5" width="18" height="2.2" fill={CUTOUT} />
        <rect x="6" y="14.2" width="4.8" height="2" rx="0.8" fill={CUTOUT} />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="3.2" y="5.8" width="17.6" height="12.4" rx="2.5" />
      <path d="M3.2 10h17.6M6.5 14.5h4" />
    </svg>
  );
}

export function IconoChequeos({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="4" fill="currentColor" />
        <path d="M12 7.5v9M7.5 12h9" stroke={CUTOUT} strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3.4" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

export function IconoConfiguracion({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M10.2 3.3a1.8 1.8 0 0 1 3.6 0l.3 1.4a7.3 7.3 0 0 1 1.7.7l1.2-.8a1.8 1.8 0 0 1 2.5 2.5l-.8 1.2c.3.5.5 1.1.7 1.7l1.4.3a1.8 1.8 0 0 1 0 3.6l-1.4.3a7.3 7.3 0 0 1-.7 1.7l.8 1.2a1.8 1.8 0 0 1-2.5 2.5l-1.2-.8c-.5.3-1.1.5-1.7.7l-.3 1.4a1.8 1.8 0 0 1-3.6 0l-.3-1.4a7.3 7.3 0 0 1-1.7-.7l-1.2.8a1.8 1.8 0 0 1-2.5-2.5l.8-1.2a7.3 7.3 0 0 1-.7-1.7l-1.4-.3a1.8 1.8 0 0 1 0-3.6l1.4-.3c.2-.6.4-1.2.7-1.7l-.8-1.2a1.8 1.8 0 0 1 2.5-2.5l1.2.8c.5-.3 1.1-.5 1.7-.7l.3-1.4Z"
          fill="currentColor"
        />
        <circle cx="12" cy="12" r="3.1" fill={CUTOUT} />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1Z" />
    </svg>
  );
}

export function IconoBlog({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="3" y="4" width="18" height="16" rx="3.2" fill="currentColor" />
        <rect x="6.2" y="7.4" width="5.4" height="4.8" rx="1" fill={CUTOUT} />
        <path
          d="M13.6 8.3h4.2M13.6 11.4h4.2M6.4 15.2h11.4"
          stroke={CUTOUT}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.6" />
      <rect x="6.6" y="7.8" width="4.6" height="4.2" rx="0.8" />
      <path d="M13.8 8.6h3.6M13.8 11.6h3.6M6.6 15.4h10.8" />
    </svg>
  );
}

export function IconoCombustible({ active = false, size = 22 }) {
  if (active) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M4.2 5.4A2.2 2.2 0 0 1 6.4 3.2h6.2a2.2 2.2 0 0 1 2.2 2.2V20.5H4.2V5.4Z"
          fill="currentColor"
        />
        <rect x="2.6" y="19.2" width="13.8" height="2" rx="1" fill="currentColor" />
        <rect x="6.3" y="5.7" width="6.4" height="4.6" rx="1" fill={CUTOUT} />
        <path
          d="M14.8 11.5h1.5a1.9 1.9 0 0 1 1.9 1.9v3.4a1.65 1.65 0 0 0 3.3 0V8.8a2 2 0 0 0-.59-1.41l-2.3-2.3"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M19.8 6.4l1.5 1.5a1 1 0 0 1 0 1.4l-.8.8"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M4.5 20.5V5.6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v14.9" />
      <path d="M3 20.5h13" />
      <rect x="6.8" y="6.2" width="5.4" height="4.2" rx="0.8" />
      <path d="M14.5 11.8h1.6a1.8 1.8 0 0 1 1.8 1.8v3.4a1.6 1.6 0 0 0 3.2 0V8.7a2 2 0 0 0-.6-1.4l-2.2-2.2" />
      <path d="M19.7 6.5l1.4 1.4a.9.9 0 0 1 0 1.3l-.7.7" />
    </svg>
  );
}

