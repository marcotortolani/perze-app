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

const SIDE_GAP = 6;

export interface TooltipPlacementInput {
  /** Centro y ancho de la barra, tope de la barra: todo en px CSS reales (ya multiplicado por la escala del viewBox). */
  barCenter: number;
  barWidth: number;
  barTop: number;
  tipWidth: number;
  tipHeight: number;
  containerWidth: number;
}

/**
 * Caja del tooltip en px CSS: `TOOLTIP_OFFSET` (48) reales entre su borde inferior y el tope de la barra. Si arriba no
 * entra (barra alta), va al costado —izquierda y, si no cabe, derecha— sin tapar la barra.
 */
export function placeTooltip({ barCenter, barWidth, barTop, tipWidth, tipHeight, containerWidth }: TooltipPlacementInput): { left: number; top: number } {
  // 48 px entre el borde INFERIOR de la caja y el tope de la barra: el dedo y la barra vecina quedan libres.
  const lift = TOOLTIP_OFFSET + tipHeight;
  if (barTop - lift >= 0) return { left: clampTooltipLeft(barCenter, tipWidth, containerWidth) - tipWidth / 2, top: barTop - lift };
  const leftSide = barCenter - barWidth / 2 - SIDE_GAP - tipWidth;
  if (leftSide >= 0) return { left: leftSide, top: barTop };
  return { left: Math.min(barCenter + barWidth / 2 + SIDE_GAP, Math.max(0, containerWidth - tipWidth)), top: barTop };
}

/**
 * Estado y handlers del tooltip de barras (hover con mouse, tap en táctil, foco con teclado).
 * Cierra con Escape o con un toque fuera del gráfico. Interno de `charts/`: lo usan `BarChart`
 * y `DivergingBar` (opt-in por `tooltip`).
 */
export function useBarTooltip(resetKey: string) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  // Cambió el conjunto de datos (flechas de ventana, cambio de vista): el índice activo ya no apunta a lo mismo.
  const [seenKey, setSeenKey] = useState(resetKey);
  if (seenKey !== resetKey) {
    setSeenKey(resetKey);
    setActiveIdx(null);
  }
  const [sizes, setSizes] = useState({ container: 0, tip: 0, tipHeight: 0 });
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
    const measure = () => setSizes({ container: wrapperEl.clientWidth, tip: tipEl.offsetWidth, tipHeight: tipEl.offsetHeight });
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
  /** Centro y ancho de la barra, y su tope, en unidades del viewBox. */
  centerX: number;
  barWidth: number;
  anchorY: number;
  viewWidth: number;
  containerWidth: number;
  tipWidth: number;
  tipHeight: number;
  setTipEl: (el: HTMLDivElement | null) => void;
}

/** Misma cajita que `LineChart` y `CategoryRadarChart`, posicionada en px reales dentro del área del gráfico. */
export function BarTooltip({ text, centerX, barWidth, anchorY, viewWidth, containerWidth, tipWidth, tipHeight, setTipEl }: BarTooltipProps) {
  // El SVG escala con su contenedor: las unidades del viewBox no son px CSS (a 375 la escala es < 1).
  const scale = containerWidth > 0 ? containerWidth / viewWidth : 0;
  const measured = scale > 0 && tipWidth > 0;
  const pos = measured ? placeTooltip({ barCenter: centerX * scale, barWidth: barWidth * scale, barTop: anchorY * scale, tipWidth, tipHeight, containerWidth }) : null;
  return (
    <div
      ref={setTipEl}
      // Decorativo para lectores de pantalla: el `aria-label` de la barra enfocada ya anuncia el valor.
      aria-hidden="true"
      data-bar-tooltip=""
      style={{
        position: "absolute",
        // Primer render (sin medidas): centrado sobre la barra; el ResizeObserver lo reubica enseguida.
        ...(pos ? { left: pos.left, top: pos.top } : { left: `${(centerX / viewWidth) * 100}%`, top: Math.max(0, anchorY - TOOLTIP_OFFSET), transform: "translateX(-50%)", visibility: "hidden" as const }),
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
