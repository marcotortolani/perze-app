/**
 * #129 — borrador que Esc / X acaban de descartar, para que "Deshacer" del
 * toast reabra el flujo con él restaurado. Vive en memoria a nivel de módulo
 * porque el toast sobrevive al flujo (y a su estado, que es por instancia).
 *
 * No se consume al leerlo: con `<Activity>` el flujo puede remontarse justo
 * después de aplicar la restauración (ver `Modal`) y tiene que volver a
 * encontrarlo. Se limpia al cerrar/guardar el flujo, y vence solo a los
 * 10 s (el toast dura 6) por si la ventana se cierra sin pasar por JS
 * (gesto de volver del sistema).
 */
const TTL_MS = 10_000;

export interface DiscardedDraftSlot<T> {
  stash: (draft: T) => void;
  peek: () => T | null;
  clear: () => void;
}

/** Un slot por flujo (captura, nueva cuenta): descartar uno no pisa el del otro. */
export function createDiscardedDraftSlot<T>(): DiscardedDraftSlot<T> {
  let discarded: { draft: T; at: number } | null = null;
  return {
    stash: (draft) => {
      discarded = { draft, at: Date.now() };
    },
    peek: () => {
      if (discarded && Date.now() - discarded.at > TTL_MS) discarded = null;
      return discarded?.draft ?? null;
    },
    clear: () => {
      discarded = null;
    },
  };
}
