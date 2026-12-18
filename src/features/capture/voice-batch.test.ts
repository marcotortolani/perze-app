import { describe, expect, it, vi } from "vitest";
import type { AccountRow } from "@/lib/db/schema";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { saveVoiceBatch, voiceBatchDraft, voiceBatchItemReady, voiceBatchShortAccounts, type VoiceBatchItem } from "./voice-batch";

function account(over: Partial<AccountRow> & { id: string }): AccountRow {
  return { name: over.id, kind: "checking", currencyCode: "UYU", currentBalance: 0n, archivedAt: null, sortOrder: 0, ...over } as AccountRow;
}

const base = {
  kind: "income",
  amountExpression: "999",
  currency: "USD",
  accountId: "other",
  counterAccountId: "x",
  counterFxRateOverride: 5n,
  captureFxRateOverride: 7n,
  captureRateScope: "market",
  amountPinnedTo: "counterAccount",
  categoryId: "old",
  occurredAt: "2026-12-07T15:00:00.000Z",
  payeeName: "old",
  payeeId: "p1",
  note: "nota",
  tagIds: ["t1"],
  burstMode: false,
  burstCount: 0,
} as CaptureDraft;

const item = (over: Partial<VoiceBatchItem> = {}): VoiceBatchItem => ({ amountExpression: "3500", payeeName: "café", categoryId: "cat", accountId: "visa", currencyCode: null, ...over });

describe("voiceBatchDraft", () => {
  it("arma un gasto limpio sobre el borrador en curso: conserva solo la fecha", () => {
    const draft = voiceBatchDraft(base, item(), account({ id: "visa", kind: "credit_card" }));
    expect(draft).toMatchObject({
      kind: "expense",
      amountExpression: "3500",
      currency: "",
      accountId: "visa",
      counterAccountId: null,
      counterFxRateOverride: null,
      captureFxRateOverride: null,
      captureRateScope: "card",
      amountPinnedTo: "account",
      categoryId: "cat",
      payeeName: "café",
      payeeId: null,
      note: "",
      tagIds: [],
      occurredAt: base.occurredAt,
    });
  });

  it("una moneda dicha distinta de la cuenta queda como moneda capturada", () => {
    expect(voiceBatchDraft(base, item({ currencyCode: "USD" }), account({ id: "visa" })).currency).toBe("USD");
    expect(voiceBatchDraft(base, item({ currencyCode: "UYU" }), account({ id: "visa" })).currency).toBe("");
  });
});

describe("voiceBatchItemReady", () => {
  const accounts = [account({ id: "visa" })];
  it("pide monto distinto de cero, categoría y una cuenta existente", () => {
    expect(voiceBatchItemReady(item(), accounts, "es-UY")).toBe(true);
    expect(voiceBatchItemReady(item({ amountExpression: "0" }), accounts, "es-UY")).toBe(false);
    expect(voiceBatchItemReady(item({ amountExpression: "" }), accounts, "es-UY")).toBe(false);
    expect(voiceBatchItemReady(item({ categoryId: null }), accounts, "es-UY")).toBe(false);
    expect(voiceBatchItemReady(item({ accountId: "nope" }), accounts, "es-UY")).toBe(false);
  });
});

describe("voiceBatchShortAccounts", () => {
  it("suma lo que el lote saca de cada cuenta de liquidez", () => {
    const accounts = [account({ id: "cash", currentBalance: 500000n }), account({ id: "visa", kind: "credit_card" })];
    // 3.000 + 3.000 = 6.000 > 5.000 de saldo, aunque cada uno por separado entra.
    expect(voiceBatchShortAccounts([item({ accountId: "cash", amountExpression: "3000" }), item({ accountId: "cash", amountExpression: "3000" })], accounts, "es-UY")).toEqual(["cash"]);
    expect(voiceBatchShortAccounts([item({ accountId: "cash", amountExpression: "3000" }), item({ accountId: "cash", amountExpression: "2000" })], accounts, "es-UY")).toEqual([]);
    // La tarjeta puede ir en negativo por diseño.
    expect(voiceBatchShortAccounts([item({ accountId: "visa", amountExpression: "999999" })], accounts, "es-UY")).toEqual([]);
  });
});

describe("saveVoiceBatch", () => {
  it("guarda todos en orden y devuelve lo guardado", async () => {
    const save = vi.fn(async (d: CaptureDraft) => ({ id: d.payeeName }));
    const softDelete = vi.fn(async () => undefined);
    const drafts = [{ ...base, payeeName: "a" }, { ...base, payeeName: "b" }];
    await expect(saveVoiceBatch(drafts, save, softDelete)).resolves.toEqual([{ id: "a" }, { id: "b" }]);
    expect(softDelete).not.toHaveBeenCalled();
  });

  it("todo o nada: si uno falla, deshace los ya guardados y relanza", async () => {
    const save = vi.fn(async (d: CaptureDraft) => {
      if (d.payeeName === "c") throw new Error("boom");
      return { id: d.payeeName };
    });
    const softDelete = vi.fn(async () => undefined);
    const drafts = ["a", "b", "c"].map((p) => ({ ...base, payeeName: p }));
    await expect(saveVoiceBatch(drafts, save, softDelete)).rejects.toThrow("boom");
    expect(softDelete.mock.calls).toEqual([["a"], ["b"]]);
  });
});
