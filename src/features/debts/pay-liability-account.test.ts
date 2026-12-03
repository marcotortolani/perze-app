import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountRow, HouseholdRow, TransactionRow } from "@/lib/db/schema";
import type { CaptureDraft } from "@/stores/capture-draft-store";

// Se prueba la decisión (qué transferencia se arma y cuándo se rechaza), no la capa de guardado.
const saveDraftAsTransaction = vi.fn(async ({ draft, account, counterAccount }: { draft: CaptureDraft; account: AccountRow; counterAccount?: AccountRow }) => ({ id: "tx-1", accountId: account.id, counterAccountId: counterAccount?.id ?? null, draft }) as unknown as TransactionRow);

vi.mock("@/features/capture/save-transaction", () => ({ saveDraftAsTransaction: (a: never) => saveDraftAsTransaction(a) }));
vi.mock("@/lib/repos/debts-repo", () => ({ debtsRepo: {} }));
vi.mock("@/lib/offline/ensure-on-server", () => ({ ensureTransactionOnServer: vi.fn() }));
vi.mock("@/features/debts/interest-category", () => ({ ensureInterestCategory: vi.fn() }));
vi.mock("@/features/debts/pending-debt-links", () => ({ completeDebtLink: vi.fn(), deferDebtLink: vi.fn(), pendingScheduleIds: async () => new Set<string>() }));

import type { Debt } from "@/lib/repos/debts-repo";
import { PayDebtError, payDebt, payLiabilityAccount, PayLiabilityError } from "./pay-debt";

const household = { id: "hh-1", baseCurrency: "UYU", baseCountry: "UY" } as HouseholdRow;
const NOW = "2026-12-03T15:00:00.000Z";

function account(overrides: Partial<AccountRow>): AccountRow {
  return { id: "acc", householdId: "hh-1", name: "Cuenta", kind: "savings", currencyCode: "UYU", currentBalance: 0n, archivedAt: null, ...overrides } as AccountRow;
}
// El IVA a pagar: el pasivo guarda lo que se debe como saldo negativo.
const taxPayable = account({ id: "tax", kind: "payable", name: "IVA a pagar", currentBalance: -1_540_000n });
const savings = account({ id: "sav", kind: "savings", currentBalance: 14_000_000n });
const usdSavings = account({ id: "usd", kind: "savings", currencyCode: "USD", currentBalance: 100_000n });

const params = { household, userId: "u-1", note: "Pago de IVA", locale: "es" as const, occurredAt: NOW };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("payLiabilityAccount", () => {
  it("pays a payable account with a transfer pinned to the liability (not an expense)", async () => {
    await payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: savings, amount: 1_000_000n, rate: null });
    const call = saveDraftAsTransaction.mock.calls[0]![0];
    expect(call.draft.kind).toBe("transfer");
    expect(call.draft.accountId).toBe("sav");
    expect(call.draft.counterAccountId).toBe("tax");
    expect(call.draft.amountExpression).toBe("10000");
    expect(call.draft.amountPinnedTo).toBe("counterAccount");
    expect(call.draft.occurredAt).toBe(NOW);
    expect(call.account.id).toBe("sav");
    expect(call.counterAccount?.id).toBe("tax");
  });

  it("allows a partial payment and the exact balance", async () => {
    await payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: savings, amount: 100_000n, rate: null });
    await payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: savings, amount: 1_540_000n, rate: null });
    expect(saveDraftAsTransaction).toHaveBeenCalledTimes(2);
  });

  it("rejects an amount above what the account owes unless overpaying is allowed, and saves nothing", async () => {
    await expect(payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: savings, amount: 1_540_001n, rate: null })).rejects.toThrow("principal exceeds outstanding");
    expect(saveDraftAsTransaction).not.toHaveBeenCalled();
  });

  it("lets a payable account be overpaid with allowOverpay: it ends in credit", async () => {
    await payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: savings, amount: 2_000_000n, rate: null, allowOverpay: true });
    expect(saveDraftAsTransaction).toHaveBeenCalledTimes(1);
    expect(saveDraftAsTransaction.mock.calls[0]![0].draft.amountExpression).toBe("20000");
  });

  it("allowOverpay does not relax the cap for a loan or a credit card", async () => {
    const loan = account({ id: "loan", kind: "loan", currentBalance: -1_000_000n });
    await expect(payLiabilityAccount({ ...params, liabilityAccount: loan, source: savings, amount: 1_000_001n, rate: null, allowOverpay: true })).rejects.toThrow("principal exceeds outstanding");
    expect(saveDraftAsTransaction).not.toHaveBeenCalled();
  });

  it("still blocks an overpayment when the source cannot afford it", async () => {
    const poor = account({ id: "poor", kind: "cash", currentBalance: 1_600_000n });
    await expect(payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: poor, amount: 2_000_000n, rate: null, allowOverpay: true })).rejects.toThrow("insufficient funds");
  });

  it("rejects a zero or negative amount", async () => {
    await expect(payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: savings, amount: 0n, rate: null })).rejects.toThrow("principal must be positive");
    expect(saveDraftAsTransaction).not.toHaveBeenCalled();
  });

  it("blocks when the liquidity account would end below zero", async () => {
    const poor = account({ id: "poor", kind: "cash", currentBalance: 900_000n });
    await expect(payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: poor, amount: 1_000_000n, rate: null })).rejects.toThrow("insufficient funds");
    expect(saveDraftAsTransaction).not.toHaveBeenCalled();
  });

  it("never takes a payable (or any liability) as the source", async () => {
    const otherPayable = account({ id: "partner", kind: "payable", currentBalance: -5_000_000n });
    await expect(payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: otherPayable, amount: 100_000n, rate: null })).rejects.toThrow("source must be a liquidity account");
  });

  it("rejects a non-liability target and a source equal to the target", async () => {
    await expect(payLiabilityAccount({ ...params, liabilityAccount: savings, source: usdSavings, amount: 100n, rate: null })).rejects.toThrow("debt account must be a liability account");
    await expect(payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: taxPayable, amount: 100n, rate: null })).rejects.toThrow();
  });

  describe("across currencies (needs_fx)", () => {
    it("refuses to pay without a rate: never rate 1, never saved pending", async () => {
      await expect(payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: usdSavings, amount: 100_000n, rate: null })).rejects.toThrow("rate required across currencies");
      expect(saveDraftAsTransaction).not.toHaveBeenCalled();
    });

    it("pays with the typed rate as the counter-account override", async () => {
      // 1 USD = 40 UYU, en unidades escaladas de la tasa (12 decimales).
      const rate = 40_000_000_000_000n;
      await payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: usdSavings, amount: 400_000n, rate });
      const draft = saveDraftAsTransaction.mock.calls[0]![0].draft;
      expect(draft.counterFxRateOverride).toBe(rate);
      expect(draft.currency).toBe("UYU");
    });

    it("blocks when the converted debit exceeds the foreign balance", async () => {
      const rate = 40_000_000_000_000n;
      // 15.400 UYU a 40 = 385 USD, y la cuenta tiene 1.000 USD → alcanza; con 2 USD no.
      const poor = account({ id: "usd2", kind: "savings", currencyCode: "USD", currentBalance: 200n });
      await expect(payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: poor, amount: 1_540_000n, rate })).rejects.toThrow("insufficient funds");
    });
  });

  it("throws errors that existing debt callers can still catch as PayDebtError", async () => {
    const error = await payLiabilityAccount({ ...params, liabilityAccount: taxPayable, source: savings, amount: 0n, rate: null }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PayLiabilityError);
    expect(error).toBeInstanceOf(PayDebtError);
  });
});

describe("payDebt y la moneda de la deuda", () => {
  it("rejects a debt whose currency differs from its account (the amount would be read in the wrong currency)", async () => {
    const loan = account({ id: "loan", kind: "loan", currencyCode: "UYU", currentBalance: -8_000_000n });
    const usdDebt = { id: "d", currencyCode: "USD", kind: "loan" } as Debt;
    await expect(
      payDebt({ household, userId: "u-1", debt: usdDebt, debtAccount: loan, source: savings, principal: 100n, interest: 0n, rate: null, scheduleIds: [], note: "", interestCategoryLabel: "Intereses", locale: "es" })
    ).rejects.toThrow("debt currency must match the debt account");
    expect(saveDraftAsTransaction).not.toHaveBeenCalled();
  });
});
