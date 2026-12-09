import { describe, expect, it, vi } from "vitest";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { captureDismissPolicy } from "./capture-dismiss";
import { clearDiscardedDraft, peekDiscardedDraft, stashDiscardedDraft } from "./discarded-draft";

function draft(over: Partial<CaptureDraft> = {}): CaptureDraft {
  return {
    kind: "expense",
    amountExpression: "",
    currency: "",
    accountId: null,
    counterAccountId: null,
    counterFxRateOverride: null,
    captureFxRateOverride: null,
    captureRateScope: "card",
    amountPinnedTo: "account",
    categoryId: null,
    occurredAt: "2026-12-09T12:00:00.000Z",
    payeeName: "",
    payeeId: null,
    note: "",
    tagIds: [],
    burstMode: false,
    burstCount: 0,
    ...over,
  };
}

describe("captureDismissPolicy", () => {
  it("el click afuera nunca cierra, con o sin borrador", () => {
    const onDiscard = vi.fn();
    expect(captureDismissPolicy("backdrop", draft(), draft(), onDiscard)).toBe("block");
    expect(captureDismissPolicy("backdrop", draft({ amountExpression: "50" }), draft(), onDiscard)).toBe("block");
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it.each(["esc", "close"] as const)("%s con borrador cierra y entrega una copia para deshacer", (source) => {
    const onDiscard = vi.fn();
    const current = draft({ amountExpression: "1200" });
    expect(captureDismissPolicy(source, current, draft(), onDiscard)).toBe("close");
    expect(onDiscard).toHaveBeenCalledWith(current);
  });

  it.each(["esc", "close"] as const)("%s sin borrador cierra directo, sin toast", (source) => {
    const onDiscard = vi.fn();
    expect(captureDismissPolicy(source, draft(), draft(), onDiscard)).toBe("close");
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it("deshacer: el borrador descartado queda disponible para reabrir la captura", () => {
    const discarded = draft({ amountExpression: "1200", categoryId: "c1" });
    stashDiscardedDraft(discarded);
    expect(peekDiscardedDraft()).toEqual(discarded);
    clearDiscardedDraft();
    expect(peekDiscardedDraft()).toBeNull();
  });
});
