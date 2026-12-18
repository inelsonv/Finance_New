import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const VIEWPORT_MARGIN = 12;
const OFFSET = 8;

function clamp(val, min, max) {
  if (max < min) return min;
  return Math.min(Math.max(val, min), max);
}

function computeTooltipCoords(triggerRect, tooltipRect, preferredPlacement = "top") {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const tw = tooltipRect.width || 240;
  const th = tooltipRect.height || 64;

  const canTop = triggerRect.top - OFFSET - th >= VIEWPORT_MARGIN;
  const canBottom = triggerRect.bottom + OFFSET + th <= vh - VIEWPORT_MARGIN;
  const canLeft = triggerRect.left - OFFSET - tw >= VIEWPORT_MARGIN;
  const canRight = triggerRect.right + OFFSET + tw <= vw - VIEWPORT_MARGIN;

  let placement = preferredPlacement;
  if (placement === "top" && !canTop && canBottom) placement = "bottom";
  else if (placement === "bottom" && !canBottom && canTop) placement = "top";
  else if (placement === "left" && !canLeft && canRight) placement = "right";
  else if (placement === "right" && !canRight && canLeft) placement = "left";

  let top = 0;
  let left = 0;

  if (placement === "top") {
    top = triggerRect.top - OFFSET - th;
    left = triggerRect.left + triggerRect.width / 2 - tw / 2;
  } else if (placement === "bottom") {
    top = triggerRect.bottom + OFFSET;
    left = triggerRect.left + triggerRect.width / 2 - tw / 2;
  } else if (placement === "left") {
    top = triggerRect.top + triggerRect.height / 2 - th / 2;
    left = triggerRect.left - OFFSET - tw;
  } else {
    top = triggerRect.top + triggerRect.height / 2 - th / 2;
    left = triggerRect.right + OFFSET;
  }

  return {
    top: clamp(top, VIEWPORT_MARGIN, vh - VIEWPORT_MARGIN - th),
    left: clamp(left, VIEWPORT_MARGIN, vw - VIEWPORT_MARGIN - tw),
  };
}

function TooltipPortal({ open, anchorRef, title, content, formula, placement = "top", maxWidth = 270, tooltipId }) {
  const tooltipRef = useRef(null);
  const [coords, setCoords] = useState(null);

  useLayoutEffect(() => {
    if (!open || !anchorRef.current || !tooltipRef.current) {
      setCoords(null);
      return;
    }
    const update = () => {
      if (!anchorRef.current || !tooltipRef.current) return;
      const triggerRect = anchorRef.current.getBoundingClientRect();
      const tooltipRect = tooltipRef.current.getBoundingClientRect();
      setCoords(computeTooltipCoords(triggerRect, tooltipRect, placement));
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, anchorRef, placement, title, content, formula]);

  if (!open || (!content && !title && !formula) || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      ref={tooltipRef}
      id={tooltipId}
      role="tooltip"
      className="despensa-tooltip"
      style={{
        maxWidth,
        width: "max-content",
        top: coords ? coords.top : -9999,
        left: coords ? coords.left : -9999,
        visibility: coords ? "visible" : "hidden",
      }}
    >
      {title && <div className="despensa-tooltip__title">{title}</div>}
      {content && <div className="despensa-tooltip__body">{content}</div>}
      {formula && <div className="despensa-tooltip__formula despensa-mono">{formula}</div>}
    </div>,
    document.body
  );
}

export function AppTooltip({
  title,
  content,
  formula,
  children,
  placement = "top",
  delay = 140,
  as = "span",
  fullWidth = false,
  disabled = false,
  underline = false,
  maxWidth = 270,
  className = "",
  style,
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  const timerRef = useRef(null);
  const tooltipId = useId();

  const hasTooltip = !disabled && Boolean(title || content || formula);

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimer();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onScroll = () => setOpen(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  if (!hasTooltip) {
    return children;
  }

  const Tag = as === "div" ? "div" : "span";
  const classes = [
    fullWidth ? "despensa-tooltip-trigger--block" : "despensa-tooltip-trigger",
    underline ? "despensa-concept-hint" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const handleOpen = () => {
    clearTimer();
    if (delay <= 0) {
      setOpen(true);
    } else {
      timerRef.current = setTimeout(() => setOpen(true), delay);
    }
  };

  const handleClose = () => {
    clearTimer();
    setOpen(false);
  };

  return (
    <>
      <Tag
        ref={triggerRef}
        className={classes}
        style={style}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={handleOpen}
        onMouseLeave={handleClose}
        onFocus={() => {
          clearTimer();
          setOpen(true);
        }}
        onBlur={handleClose}
      >
        {children}
      </Tag>
      <TooltipPortal
        open={open}
        anchorRef={triggerRef}
        title={title}
        content={content}
        formula={formula}
        placement={placement}
        maxWidth={maxWidth}
        tooltipId={tooltipId}
      />
    </>
  );
}

export function InfoTooltip({
  title,
  content,
  children,
  formula,
  variant = "floating",
  size,
  placement = "bottom",
  maxWidth = 260,
  ariaLabel = "Información sobre este indicador",
  className = "",
  style,
}) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const btnRef = useRef(null);
  const tooltipId = useId();
  const open = hovered || pinned;

  const body = content ?? children;
  const resolvedSize = size ?? (variant === "inline" ? 17 : 20);

  useEffect(() => {
    if (!pinned) return;
    const onOutside = (e) => {
      if (btnRef.current && !btnRef.current.contains(e.target)) {
        setPinned(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setPinned(false);
        setHovered(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [pinned]);

  const wrapperStyle =
    variant === "floating"
      ? { position: "absolute", top: 12, right: 12, zIndex: 2, ...style }
      : { display: "inline-flex", alignItems: "center", verticalAlign: "middle", ...style };

  return (
    <span className={className} style={wrapperStyle}>
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        className={`despensa-info-btn ${open ? "is-open" : ""}`}
        style={{
          width: resolvedSize,
          height: resolvedSize,
          fontSize: resolvedSize <= 18 ? 10 : 11,
        }}
        onClick={(e) => {
          e.stopPropagation();
          setPinned((p) => !p);
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
      >
        i
      </button>
      <TooltipPortal
        open={open}
        anchorRef={btnRef}
        title={title}
        content={body}
        formula={formula}
        placement={placement}
        maxWidth={maxWidth}
        tooltipId={tooltipId}
      />
    </span>
  );
}

export default AppTooltip;
