import type { ModalDismissResult, ModalDismissSource } from "@/components/modal";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { isDraftDirty } from "./draft-dirty";

/**
 * #129 — política de cierre de la captura dentro de la ventana de desktop.
 * El click afuera nunca cierra (un click que se escapa del keypad no puede
 * tirar lo tipeado). Esc y la X cierran; si había borrador, `onDiscard`
 * recibe una copia para ofrecer "Deshacer". Sin borrador, cierra directo.
 */
export function captureDismissPolicy(
  source: ModalDismissSource,
  current: CaptureDraft,
  initial: CaptureDraft,
  onDiscard: (draft: CaptureDraft) => void
): ModalDismissResult {
  if (source === "backdrop") return "block";
  if (isDraftDirty(current, initial)) onDiscard(current);
  return "close";
}
