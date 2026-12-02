import { create } from "zustand";
import { persist } from "zustand/middleware";
import { nullableNumberOr, oneOf, sanitizedPersist } from "@/lib/stores/persist-sanitize";
import type { PwaOfferPhase } from "@/lib/pwa/install-offer";

export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

interface PwaState {
  /**
   * El navegador dispara `beforeinstallprompt` una sola vez, apenas se
   * cumplen sus heurísticas — puede pasar antes de que el usuario visite
   * Ajustes. Por eso el listener vive una sola vez en `Providers` (ver
   * `pwa-install-listener.tsx`) y guarda el evento acá, no en cada pantalla
   * que lo necesita (Ajustes K3 y el post-primer-gasto A10, que antes tenía
   * su propio listener duplicado). No se persiste: el evento no sobrevive
   * a una recarga.
   */
  deferredPrompt: BeforeInstallPromptEvent | null;
  setDeferredPrompt: (event: BeforeInstallPromptEvent | null) => void;

  /**
   * Estado de la oferta de instalación (persistido, ver
   * `lib/pwa/install-offer.ts`): cuántos gastos se guardaron en total, en
   * qué fase está la oferta y cuántos gastos llevaba al rechazarla.
   */
  expensesSaved: number;
  offerPhase: PwaOfferPhase;
  declinedAtCount: number;
  recordExpenseSaved: () => void;
  declineOffer: () => void;
  closeOffer: () => void;
}

type PersistedPwa = Pick<PwaState, "expensesSaved" | "offerPhase" | "declinedAtCount">;

function sanitize(persisted: unknown): PersistedPwa {
  const p = (persisted ?? {}) as Record<string, unknown>;
  const count = (v: unknown) => Math.max(0, Math.floor(nullableNumberOr()(v) ?? 0));
  return {
    expensesSaved: count(p.expensesSaved),
    offerPhase: oneOf<PwaOfferPhase>(["pending", "declined", "done"], "pending")(p.offerPhase),
    declinedAtCount: count(p.declinedAtCount),
  };
}

export const usePwaStore = create<PwaState>()(
  persist(
    (set) => ({
      deferredPrompt: null,
      setDeferredPrompt: (deferredPrompt) => set({ deferredPrompt }),
      expensesSaved: 0,
      offerPhase: "pending",
      declinedAtCount: 0,
      recordExpenseSaved: () => set((s) => ({ expensesSaved: s.expensesSaved + 1 })),
      // Solo desde `pending` → `declined`; si ya estaba cerrada no se reabre.
      declineOffer: () => set((s) => (s.offerPhase === "pending" ? { offerPhase: "declined", declinedAtCount: s.expensesSaved } : s)),
      closeOffer: () => set({ offerPhase: "done" }),
    }),
    {
      name: "perze-pwa",
      version: 1,
      // El evento del navegador no es serializable ni sobrevive a la recarga.
      partialize: (s): PersistedPwa => ({ expensesSaved: s.expensesSaved, offerPhase: s.offerPhase, declinedAtCount: s.declinedAtCount }),
      ...sanitizedPersist<PwaState, PersistedPwa>(sanitize),
    }
  )
);
