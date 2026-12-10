import type { CaptureDraft } from "@/stores/capture-draft-store";

/**
 * #129 — borrador que Esc / X acaban de descartar, para que "Deshacer" del
 * toast reabra la captura con él restaurado. Vive en memoria a nivel de
 * módulo porque el toast sobrevive a `CaptureFlow` (y a su store de Zustand,
 * que es por instancia).
 *
 * No se consume al leerlo: con `<Activity>` el flujo puede remontarse justo
 * después de aplicar la restauración (ver `Modal`) y tiene que volver a
 * encontrarlo. Se limpia al cerrar/guardar la captura, y vence solo a los
 * 10 s (el toast dura 6) por si la ventana se cierra sin pasar por JS
 * (gesto de volver del sistema).
 */
const TTL_MS = 10_000;

let discarded: { draft: CaptureDraft; at: number } | null = null;

export function stashDiscardedDraft(draft: CaptureDraft): void {
  discarded = { draft, at: Date.now() };
}

export function peekDiscardedDraft(): CaptureDraft | null {
  if (!discarded) return null;
  if (Date.now() - discarded.at > TTL_MS) {
    discarded = null;
    return null;
  }
  return discarded.draft;
}

export function clearDiscardedDraft(): void {
  discarded = null;
}
