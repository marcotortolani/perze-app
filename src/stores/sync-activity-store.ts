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
 *
 * `pulledHouseholdId` es el hogar del último pull que terminó bien en esta
 * sesión. El motor cliente de recurrentes lo espera antes de materializar:
 * con la copia local de las reglas sin refrescar puede cargar una regla que
 * otro dispositivo ya archivó.
 */
interface SyncActivityState {
  pulls: number;
  pulledHouseholdId: string | null;
  beginPull: () => void;
  endPull: () => void;
  markPulled: (householdId: string) => void;
}

export const useSyncActivityStore = create<SyncActivityState>()((set) => ({
  pulls: 0,
  pulledHouseholdId: null,
  beginPull: () => set((s) => ({ pulls: s.pulls + 1 })),
  endPull: () => set((s) => ({ pulls: Math.max(0, s.pulls - 1) })),
  markPulled: (householdId) => set({ pulledHouseholdId: householdId }),
}));
