import { create } from "zustand";

/**
 * Estado visible del sync (#104): solo lo que el header necesita pintar.
 * No persiste — si se persistiera, una recarga a mitad de pull dejaría el
 * punto pulsando.
 *
 * `pulls` es un contador y no un booleano: los ticks del loop pueden
 * solaparse (el evento `online` llama a `tick()` sin esperar al que corre)
 * y un loop viejo que se desmonta (remount, StrictMode) no debe apagar el
 * pull del nuevo. Cada pull suma con `beginPull` y resta solo lo suyo con
 * `endPull`; hay pull en curso si `pulls > 0`.
 */
interface SyncActivityState {
  pulls: number;
  beginPull: () => void;
  endPull: () => void;
}

export const useSyncActivityStore = create<SyncActivityState>()((set) => ({
  pulls: 0,
  beginPull: () => set((s) => ({ pulls: s.pulls + 1 })),
  endPull: () => set((s) => ({ pulls: Math.max(0, s.pulls - 1) })),
}));
