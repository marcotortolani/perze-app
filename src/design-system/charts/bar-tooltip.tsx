"use client";

import { useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";

/** Offset vertical del tooltip sobre la barra: el dedo no lo tapa (regla de gráficos, `docs/02-design-system.md`). */
export const TOOLTIP_OFFSET = 48;

/**
 * Centro del tooltip en px, acotado para que su caja quede entera dentro del gráfico (la última
 * barra no lo recorta). Sin medidas (jsdom, primer render) devuelve el centro sin tocar.
 */
export function clampTooltipLeft(center: number, tipWidth: number, containerWidth: number): number {
  if (containerWidth <= 0 || tipWidth <= 0) return center;
  const half = tipWidth / 2;
  if (tipWidth >= containerWidth) return containerWidth / 2;
  return Math.min(Math.max(center, half), containerWidth - half);
}

/**
 * Estado y handlers del tooltip de barras (hover con mouse, tap en táctil, foco con teclado).
 * Cierra con Escape o con un toque fuera del gráfico. Interno de `charts/`: lo usan `BarChart`
 * y `DivergingBar` (opt-in por `tooltip`).
 */
export function useBarTooltip() {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [sizes, setSizes] = useState({ container: 0, tip: 0 });
  // Refs de callback a estado (no `useRef`): se pasan al render y se miden en el layout effect.
  const [wrapperEl, setWrapperEl] = useState<HTMLDivElement | null>(null);
  const [tipEl, setTipEl] = useState<HTMLDivElement | null>(null);
  const open = activeIdx !== null;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveIdx(null);
    };
    const onDown = (e: PointerEvent) => {
      if (!wrapperEl?.contains(e.target as Node)) setActiveIdx(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open, wrapperEl]);

  // ResizeObserver mide en su callback (no setState en el cuerpo del effect) y dispara al empezar a observar.
  useEffect(() => {
    if (!wrapperEl || !tipEl || typeof ResizeObserver === "undefined") return;
    const measure = () => setSizes({ container: wrapperEl.clientWidth, tip: tipEl.offsetWidth });
    const observer = new ResizeObserver(measure);
    observer.observe(wrapperEl);
    observer.observe(tipEl);
    return () => observer.disconnect();
  }, [wrapperEl, tipEl]);

  const handlers = (idx: number) => ({
    onPointerEnter: (e: ReactPointerEvent<SVGElement>) => {
      if (e.pointerType === "mouse") setActiveIdx(idx);
    },
    onPointerLeave: (e: ReactPointerEvent<SVGElement>) => {
      if (e.pointerType === "mouse") setActiveIdx(null);
    },
    // Táctil: tocar la barra abierta la cierra; con mouse el click solo la mantiene abierta.
    onPointerDown: (e: ReactPointerEvent<SVGElement>) => setActiveIdx((cur) => (e.pointerType !== "mouse" && cur === idx ? null : idx)),
    onFocus: () => setActiveIdx(idx),
    onBlur: () => setActiveIdx((cur) => (cur === idx ? null : cur)),
  });

  return { activeIdx, setWrapperEl, setTipEl, sizes, handlers };
}

export interface BarTooltipProps {
  text: string;
  /** Centro de la barra en unidades del viewBox. */
  centerX: number;
  /** Punto de anclaje vertical (tope de la barra) en unidades del viewBox. */
  anchorY: number;
  viewWidth: number;
  containerWidth: number;
  tipWidth: number;
  setTipEl: (el: HTMLDivElement | null) => void;
}

/** Misma cajita que `LineChart` y `CategoryRadarChart`, posicionada y acotada al área del gráfico. */
export function BarTooltip({ text, centerX, anchorY, viewWidth, containerWidth, tipWidth, setTipEl }: BarTooltipProps) {
  const scale = containerWidth > 0 ? containerWidth / viewWidth : 1;
  const px = centerX * scale;
  const left = containerWidth > 0 ? clampTooltipLeft(px, tipWidth, containerWidth) : undefined;
  return (
    <div
      ref={setTipEl}
      role="status"
      style={{
        position: "absolute",
        ...(left !== undefined ? { left } : { left: `${(centerX / viewWidth) * 100}%` }),
        top: Math.max(0, anchorY * scale - TOOLTIP_OFFSET),
        transform: "translateX(-50%)",
        background: "var(--surface-3)",
        color: "var(--text-primary)",
        borderRadius: "var(--radius-input)",
        padding: "6px 10px",
        fontSize: 12,
        whiteSpace: "nowrap",
        pointerEvents: "none",
        boxShadow: "var(--shadow-sheet)",
      }}
    >
      {text}
    </div>
  );
}
