import { toast } from "sonner";

/** #050 — 5 a 8 s según la regla "reversible, no confirmable" (`CLAUDE.md`). */
export const UNDO_TOAST_MS = 6000;

/**
 * Toast con Deshacer para archivar/borrar: la acción ya se ejecutó y el
 * usuario puede revertirla. Un solo lugar para que duración y forma no
 * diverjan entre las pantallas. Si el Deshacer falla, se avisa con un
 * toast de error en vez de dejar la promesa rechazada sin manejar.
 */
export function showUndoToast(message: string, undoLabel: string, onUndo: () => Promise<void>, errorMessage: string): void {
  toast(message, {
    duration: UNDO_TOAST_MS,
    action: {
      label: undoLabel,
      onClick: () => onUndo().catch(() => { toast.error(errorMessage); }),
    },
  });
}
