import { describe, expect, it } from "vitest";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { isDraftDirty } from "./draft-dirty";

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

describe("isDraftDirty", () => {
  it("un borrador intacto está limpio, aunque cuenta y moneda se hayan autocompletado", () => {
    expect(isDraftDirty(draft({ accountId: "a1", currency: "USD" }), draft())).toBe(false);
  });

  it("un monto en cero cuenta como vacío", () => {
    expect(isDraftDirty(draft({ amountExpression: "0" }), draft())).toBe(false);
  });

  it.each<[string, Partial<CaptureDraft>]>([
    ["monto", { amountExpression: "1200" }],
    ["categoría", { categoryId: "c1" }],
    ["nota", { note: "taxi" }],
    ["comercio", { payeeName: "Kiosco" }],
    ["fecha", { occurredAt: "2026-12-01T12:00:00.000Z" }],
    ["etiquetas", { tagIds: ["t1"] }],
  ])("cambiar %s lo ensucia", (_label, over) => {
    expect(isDraftDirty(draft(over), draft())).toBe(true);
  });

  it("un borrador precargado por URL está limpio hasta que se edita", () => {
    const initial = draft({ amountExpression: "500", note: "tarjeta" });
    expect(isDraftDirty(draft({ amountExpression: "500", note: "tarjeta" }), initial)).toBe(false);
    expect(isDraftDirty(draft({ amountExpression: "5000", note: "tarjeta" }), initial)).toBe(true);
  });
});
