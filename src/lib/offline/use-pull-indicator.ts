"use client";

import { useEffect, useRef, useState } from "react";
import { useSyncActivityStore } from "@/stores/sync-activity-store";

/**
 * Un pull que tarda menos que esto no se muestra: el loop corre cada 30 s
 * y la mayoría de los ticks terminan en pocos cientos de ms contra una
 * base al día — un destello de 100 ms cada medio minuto se lee como
 * parpadeo, no como "se está actualizando".
 */
export const PULL_SHOW_DELAY_MS = 300;
/** Una vez visible, se queda al menos esto para que el pulso se llegue a percibir. */
export const PULL_MIN_VISIBLE_MS = 700;

/**
 * `pulling` crudo del store → booleano apto para el `SyncDot`: aparece
 * recién pasados `PULL_SHOW_DELAY_MS` y, si apareció, dura al menos
 * `PULL_MIN_VISIBLE_MS`. Corta solo cuando el pull termina (o falla: el
 * loop lo apaga en `finally`).
 */
export function usePullIndicator(): boolean {
  const pulling = useSyncActivityStore((s) => s.pulling);
  const [visible, setVisible] = useState(false);
  const shownAt = useRef(0);

  useEffect(() => {
    if (pulling) {
      const id = setTimeout(() => {
        shownAt.current = Date.now();
        setVisible(true);
      }, PULL_SHOW_DELAY_MS);
      return () => clearTimeout(id);
    }
    if (!visible) return;
    const remaining = Math.max(0, PULL_MIN_VISIBLE_MS - (Date.now() - shownAt.current));
    const id = setTimeout(() => setVisible(false), remaining);
    return () => clearTimeout(id);
  }, [pulling, visible]);

  return visible;
}
