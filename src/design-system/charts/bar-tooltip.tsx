"use client";

import { useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";

/**
 * Franja fija sobre el área de barras donde vive la caja del tooltip. Queda por encima de cualquier barra y
 * etiqueta (nunca las toca) y, en táctil, por encima del dedo. Se reserva siempre: abrir no mueve el layout.
 */
export const TOOLTIP_STRIP = 36;

/** Con una barra activa, las demás se atenúan: se entiende a cuál pertenece el tooltip. */
export const DIMMED_OPACITY = 0.4;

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

/** Esquina izquierda de la caja en la franja: alineada en X con la barra activa y acotada a los bordes. */
export function placeTooltip(barCenter: number, tipWidth: number, containerWidth: number): { left: number; top: number } {
  return { left: clampTooltipLeft(barCenter, tipWidth, containerWidth) - tipWidth / 2, top: 0 };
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
  /** Centro de la barra activa en unidades del viewBox. */
  centerX: number;
  viewWidth: number;
  containerWidth: number;
  tipWidth: number;
  setTipEl: (el: HTMLDivElement | null) => void;
}

/** Misma cajita que `LineChart` y `CategoryRadarChart`, en la franja fija sobre el gráfico (px reales). */
export function BarTooltip({ text, centerX, viewWidth, containerWidth, tipWidth, setTipEl }: BarTooltipProps) {
  // El SVG escala con su contenedor: las unidades del viewBox no son px CSS (a 375 la escala es < 1).
  const scale = containerWidth > 0 ? containerWidth / viewWidth : 0;
  const pos = scale > 0 && tipWidth > 0 ? placeTooltip(centerX * scale, tipWidth, containerWidth) : null;
  return (
    <div
      ref={setTipEl}
      // Decorativo para lectores de pantalla: el `aria-label` de la barra enfocada ya anuncia el valor.
      aria-hidden="true"
      data-bar-tooltip=""
      style={{
        position: "absolute",
        // Primer render (sin medidas): oculto en el centro de la barra; el ResizeObserver lo ubica enseguida.
        ...(pos ? { left: pos.left, top: pos.top } : { left: `${(centerX / viewWidth) * 100}%`, top: 0, transform: "translateX(-50%)", visibility: "hidden" as const }),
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
