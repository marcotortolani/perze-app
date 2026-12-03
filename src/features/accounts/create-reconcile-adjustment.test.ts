import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountRow, HouseholdRow } from "@/lib/db/schema";
import { money } from "@/lib/money/money";

const create = vi.fn(async (input: Record<string, unknown>) => ({ id: "tx1", ...input }));
const resolveFx = vi.fn(async () => ({ fxRate: 1n, fxSource: "identity", fxProvider: null, fxQuoteKind: null, fxResolvedAt: "2026-12-02", amountBase: 5000n }));

vi.mock("@/lib/repos/transactions-repo", () => ({ transactionsRepo: { create: (input: Record<string, unknown>) => create(input) } }));
vi.mock("@/features/capture/save-transaction", () => ({ resolveFxForAccountCurrency: (...args: unknown[]) => resolveFx(...(args as [])) }));

import { createReconcileAdjustment } from "./create-reconcile-adjustment";

const household = { id: "h1", baseCurrency: "UYU" } as HouseholdRow;
const account = { id: "a1", currencyCode: "UYU", visibility: "household" } as AccountRow;

beforeEach(() => {
  create.mockClear();
  resolveFx.mockClear();
});

describe("createReconcileAdjustment", () => {
  it("crea un movimiento `adjustment` por la diferencia, en la moneda de la cuenta y sin categoría", async () => {
    await createReconcileAdjustment({ household, userId: "u1", account, diff: money(5000n, "UYU"), note: "Ajuste por conciliación" });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]![0]).toMatchObject({
      householdId: "h1",
      createdBy: "u1",
      kind: "adjustment",
      accountId: "a1",
      amount: 5000n,
      currencyCode: "UYU",
      originalAmount: null,
      categoryId: null,
      note: "Ajuste por conciliación",
      status: "cleared",
      source: "manual",
      amountBase: 5000n,
    });
  });

  it("resuelve el FX por la cadena normal (no hardcodea identity/pending)", async () => {
    await createReconcileAdjustment({ household, userId: "u1", account, diff: money(-300n, "UYU"), note: "x" });
    expect(resolveFx).toHaveBeenCalledTimes(1);
  });

  it("una cuenta con visibilidad `custom` no filtra el ajuste: cae a `private`", async () => {
    await createReconcileAdjustment({ household, userId: "u1", account: { ...account, visibility: "custom" }, diff: money(1n, "UYU"), note: "x" });
    expect(create.mock.calls[0]![0]).toMatchObject({ visibility: "private" });
  });
});
