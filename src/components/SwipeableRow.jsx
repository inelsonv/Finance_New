import React, { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";

const DEFAULT_REVEAL = 78;
const AXIS_LOCK_PX = 8;

// Envuelve una fila para permitir deslizarla hacia la izquierda (default) o
// hacia la derecha (direction="right") y revelar un botón rojo de eliminar.
// Soporta gestos táctiles (móvil) y arrastre con puntero/ratón sin interferir
// con el scroll vertical ni disparar clics accidentales sobre la fila.
export default function SwipeableRow({
  children,
  onDelete,
  direction = "left",
  disabled = false,
  borderRadius = 0,
  background = "var(--card)",
  deleteLabel = "Eliminar",
  revealWidth = DEFAULT_REVEAL,
}) {
  const isRight = direction === "right";
  const [dx, setDx] = useState(0);
  const [open, setOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const dxRef = useRef(0);
  const pointerIdRef = useRef(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const baseOffsetRef = useRef(0);
  const intentRef = useRef(null); // null | "horizontal" | "vertical"
  const capturedRef = useRef(false);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (suppressTimerRef.current) clearTimeout(suppressTimerRef.current);
    };
  }, []);

  const setOffset = (val) => {
    dxRef.current = val;
    setDx(val);
  };

  const cerrar = () => {
    if (!mountedRef.current) return;
    setOffset(0);
    setOpen(false);
  };

  if (disabled) {
    return <>{children}</>;
  }

  const onPointerDown = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    pointerIdRef.current = e.pointerId;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    baseOffsetRef.current = open ? (isRight ? revealWidth : -revealWidth) : 0;
    intentRef.current = null;
    capturedRef.current = false;
  };

  const onPointerMove = (e) => {
    if (pointerIdRef.current !== e.pointerId) return;

    const deltaX = e.clientX - startXRef.current;
    const deltaY = e.clientY - startYRef.current;

    if (intentRef.current === null) {
      if (Math.abs(deltaX) < AXIS_LOCK_PX && Math.abs(deltaY) < AXIS_LOCK_PX) {
        return;
      }
      if (Math.abs(deltaY) > Math.abs(deltaX)) {
        intentRef.current = "vertical";
        return;
      }
      // Si la fila está cerrada y el usuario arrastra en sentido contrario, no capturar
      if (!open && ((isRight && deltaX < 0) || (!isRight && deltaX > 0))) {
        intentRef.current = "vertical";
        return;
      }
      intentRef.current = "horizontal";
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        capturedRef.current = true;
      } catch {
        capturedRef.current = false;
      }
    }

    if (intentRef.current !== "horizontal") return;

    const raw = baseOffsetRef.current + deltaX;
    let clamped;
    if (isRight) {
      if (raw <= 0) clamped = 0;
      else if (raw > revealWidth) clamped = revealWidth + Math.min(24, (raw - revealWidth) * 0.35);
      else clamped = raw;
    } else {
      if (raw >= 0) clamped = 0;
      else if (raw < -revealWidth) clamped = -revealWidth - Math.min(24, (-raw - revealWidth) * 0.35);
      else clamped = raw;
    }
    setOffset(clamped);
  };

  const finishGesture = (e) => {
    if (pointerIdRef.current !== e.pointerId) return;

    if (capturedRef.current) {
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // noop
      }
      capturedRef.current = false;
    }

    const wasHorizontal = intentRef.current === "horizontal";
    pointerIdRef.current = null;
    intentRef.current = null;
    setIsDragging(false);

    if (!wasHorizontal) return;

    suppressClickRef.current = true;
    if (suppressTimerRef.current) clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = setTimeout(() => {
      suppressClickRef.current = false;
    }, 260);

    const threshold = revealWidth * 0.42;
    if (isRight) {
      if (dxRef.current >= threshold) {
        setOffset(revealWidth);
        setOpen(true);
      } else {
        setOffset(0);
        setOpen(false);
      }
    } else {
      if (dxRef.current <= -threshold) {
        setOffset(-revealWidth);
        setOpen(true);
      } else {
        setOffset(0);
        setOpen(false);
      }
    }
  };

  const onClickCapture = (e) => {
    if (suppressClickRef.current) {
      e.stopPropagation();
      e.preventDefault();
      suppressClickRef.current = false;
      return;
    }
    if (open) {
      e.stopPropagation();
      e.preventDefault();
      cerrar();
    }
  };

  const handleDeleteClick = async (e) => {
    e.stopPropagation();
    try {
      await onDelete?.();
    } finally {
      cerrar();
    }
  };

  const showAction = open || Math.abs(dx) > 0.5;
  const actionTrayWidth = Math.max(revealWidth, Math.ceil(Math.abs(dx)));

  return (
    <div
      style={{
        position: "relative",
        overflow: "hidden",
        borderRadius,
      }}
    >
      <div
        aria-hidden={!showAction}
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          ...(isRight ? { left: 0 } : { right: 0 }),
          width: actionTrayWidth,
          display: "flex",
          alignItems: "center",
          justifyContent: isRight ? "flex-start" : "flex-end",
          background: "var(--stamp)",
          visibility: showAction ? "visible" : "hidden",
          pointerEvents: open ? "auto" : "none",
        }}
      >
        <button
          type="button"
          onClick={handleDeleteClick}
          aria-label={deleteLabel}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 3,
            width: revealWidth,
            height: "100%",
            background: "transparent",
            border: "none",
            color: "#fff",
            cursor: "pointer",
            padding: 0,
          }}
        >
          <Trash2 size={17} />
          <span style={{ fontSize: 10, fontWeight: 600 }}>{deleteLabel}</span>
        </button>
      </div>
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishGesture}
        onPointerCancel={finishGesture}
        onClickCapture={onClickCapture}
        style={{
          transform: `translate3d(${dx}px, 0, 0)`,
          transition: isDragging ? "none" : "transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)",
          background,
          position: "relative",
          zIndex: 1,
          touchAction: "pan-y",
          userSelect: isDragging ? "none" : undefined,
          WebkitUserSelect: isDragging ? "none" : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
}
