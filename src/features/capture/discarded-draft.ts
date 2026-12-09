import type { CaptureDraft } from "@/stores/capture-draft-store";

/**
 * #129 — borrador que Esc / X acaban de descartar, para que "Deshacer" del
 * toast reabra la captura con él restaurado. Vive en memoria a nivel de
 * módulo porque el toast sobrevive a `CaptureFlow` (y a su store de Zustand,
 * que es por instancia). Se lee con `peek` (idempotente: el inicializador de
 * `useState` puede correr dos veces en dev) y se limpia después de montar.
 */
let discarded: CaptureDraft | null = null;

export function stashDiscardedDraft(draft: CaptureDraft): void {
  discarded = draft;
}

export function peekDiscardedDraft(): CaptureDraft | null {
  return discarded;
}

export function clearDiscardedDraft(): void {
  discarded = null;
}
