import { create } from "zustand";

/**
 * Estado visible del sync (#104): solo lo que el header necesita pintar.
 * No persiste — `pulling` vale solo mientras corre el pull del loop; si
 * se persistiera, una recarga a mitad de pull dejaría el punto pulsando.
 */
interface SyncActivityState {
  pulling: boolean;
  setPulling: (pulling: boolean) => void;
}

export const useSyncActivityStore = create<SyncActivityState>()((set) => ({
  pulling: false,
  setPulling: (pulling) => set({ pulling }),
}));
