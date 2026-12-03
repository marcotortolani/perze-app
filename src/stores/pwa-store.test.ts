// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { decidePwaInstallOffer } from "@/lib/pwa/install-offer";
import { usePwaStore } from "./pwa-store";

const reset = () => usePwaStore.setState({ expensesSaved: 0, offerPhase: "pending", declinedAtCount: 0, deferredPrompt: null });

describe("usePwaStore", () => {
  beforeEach(reset);

  it("declineOffer pasa de pending a declined y guarda cuántos gastos llevaba", () => {
    usePwaStore.getState().recordExpenseSaved();
    usePwaStore.getState().recordExpenseSaved();
    usePwaStore.getState().declineOffer();
    expect(usePwaStore.getState()).toMatchObject({ offerPhase: "declined", declinedAtCount: 2 });
  });

  it("declineOffer no reabre una fase ya cerrada ni pisa el contador", () => {
    usePwaStore.getState().closeOffer();
    usePwaStore.getState().recordExpenseSaved();
    usePwaStore.getState().declineOffer();
    expect(usePwaStore.getState()).toMatchObject({ offerPhase: "done", declinedAtCount: 0 });

    usePwaStore.setState({ offerPhase: "declined", declinedAtCount: 1 });
    usePwaStore.getState().declineOffer();
    expect(usePwaStore.getState().declinedAtCount).toBe(1);
  });

  it("closeOffer es idempotente", () => {
    usePwaStore.getState().closeOffer();
    usePwaStore.getState().closeOffer();
    expect(usePwaStore.getState().offerPhase).toBe("done");
  });

  it("rehidrata con JSON corrupto cayendo a los defaults", async () => {
    localStorage.setItem("perze-pwa", JSON.stringify({ state: { expensesSaved: "x", offerPhase: "zzz", declinedAtCount: -4 }, version: 1 }));
    await usePwaStore.persist.rehydrate();
    expect(usePwaStore.getState()).toMatchObject({ expensesSaved: 0, offerPhase: "pending", declinedAtCount: 0 });
    localStorage.removeItem("perze-pwa");
  });

  it("flujo: rechazo en el onboarding, 9 gastos sin oferta y al décimo se ofrece", () => {
    const s = () => usePwaStore.getState();
    const offerAfterSave = () =>
      decidePwaInstallOffer({
        standalone: false,
        canInstall: true,
        savedKind: "expense",
        expensesSaved: s().expensesSaved,
        phase: s().offerPhase,
        declinedAtCount: s().declinedAtCount,
      });

    s().declineOffer(); // "Ahora no" en el onboarding, sin gastos todavía
    const offers: Array<"first" | "second" | null> = [];
    for (let i = 0; i < 10; i++) {
      s().recordExpenseSaved();
      offers.push(offerAfterSave());
    }
    expect(offers.slice(0, 9)).toEqual(Array(9).fill(null));
    expect(offers[9]).toBe("second");
  });
});
