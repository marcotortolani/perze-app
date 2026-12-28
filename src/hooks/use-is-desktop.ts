"use client";

import { useSyncExternalStore } from "react";

/**
 * Único corte de navegación (sidebar/TabBar, clases `lg:` de Tailwind):
 * 1024px. #135 — el split lista+detalle (`SPLIT_BREAKPOINT`) arranca ahí mismo
 * porque entre 1024 y 1279 la sidebar es un riel de 72px y entran las dos
 * columnas. `WIDE_BREAKPOINT` (1280) es donde entran la sidebar completa y el
 * home en dos columnas.
 * `useSyncExternalStore` en vez de `useState`+`useEffect` porque esto es
 * exactamente "leer un valor de una fuente externa (`matchMedia`)", el caso
 * que React documenta para ese hook.
 */
export const DESKTOP_BREAKPOINT = 1024;
export const SPLIT_BREAKPOINT = 1024;
export const WIDE_BREAKPOINT = 1280;

export function useIsDesktop(breakpointPx = DESKTOP_BREAKPOINT): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(`(min-width: ${breakpointPx}px)`);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(`(min-width: ${breakpointPx}px)`).matches,
    () => false
  );
}
