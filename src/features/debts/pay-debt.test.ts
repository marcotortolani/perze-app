import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountRow, HouseholdRow, TransactionRow } from "@/lib/db/schema";
import type { Debt } from "@/lib/repos/debts-repo";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { evaluateKeypadExpression } from "@/lib/money/keypad";
import { computeTransactionEffects } from "@/lib/repos/balance-effects";
import { classifyConsumption } from "@/lib/analytics/cash-flow";

// Repos y guardado local mockeados: se prueba la decisión (qué movimientos,
// con qué montos y en qué orden se vincula), no las capas de abajo.
const saved: { draft: CaptureDraft; row: TransactionRow }[] = [];
const saveDraftAsTransaction = vi.fn(async ({ draft, account, counterAccount }: { draft: CaptureDraft; account: AccountRow; counterAccount?: AccountRow }) => {
  const amount = evaluateKeypadExpression(draft.amountExpression, draft.currency, "es-UY").amount;
  const row = {
    id: `tx-${saved.length + 1}`,
    kind: draft.kind,
    accountId: account.id,
    counterAccountId: counterAccount?.id ?? null,
    amount,
    counterAmount: draft.kind === "transfer" ? amount : null,
    amountBase: amount,
  } as unknown as TransactionRow;
  saved.push({ draft, row });
  return row;
});
const markInstallmentPaid = vi.fn();
const ensureTransactionOnServer = vi.fn();
const ensureInterestCategory = vi.fn();
let pendingIds = new Set<string>();

vi.mock("@/features/capture/save-transaction", () => ({ saveDraftAsTransaction: (a: never) => saveDraftAsTransaction(a) }));
vi.mock("@/lib/repos/debts-repo", () => ({ debtsRepo: { markInstallmentPaid: (...a: unknown[]) => markInstallmentPaid(...a) } }));
vi.mock("@/lib/offline/ensure-on-server", () => ({ ensureTransactionOnServer: (...a: unknown[]) => ensureTransactionOnServer(...a) }));
vi.mock("@/features/debts/interest-category", () => ({ ensureInterestCategory: (...a: unknown[]) => ensureInterestCategory(...a) }));
vi.mock("@/features/debts/pending-debt-links", () => ({
  completeDebtLink: async (link: { transactionId: string; scheduleIds: string[] }) => {
    for (const id of link.scheduleIds) await markInstallmentPaid(id, link.transactionId);
    return true;
  },
  deferDebtLink: vi.fn(),
  pendingScheduleIds: async () => pendingIds,
}));

import { addToDebt, isDebtAccountSettled, payDebt, planAddToDebt, planDebtPayment, PayDebtError } from "./pay-debt";

const NOW = "2026-12-02T12:00:00.000Z";
const household = { id: "hh-1", baseCurrency: "UYU", baseCountry: "UY" } as HouseholdRow;

function account(overrides: Partial<AccountRow>): AccountRow {
  return { id: "acc", householdId: "hh-1", name: "Cuenta", kind: "savings", currencyCode: "UYU", currentBalance: 0n, archivedAt: null, ...overrides } as AccountRow;
}
const savings = account({ id: "sav", kind: "savings", currentBalance: 5_000_000n });
const loan = account({ id: "loan", kind: "loan", name: "Préstamo", currentBalance: -8_000_000n });
const debt = { id: "debt-1", currencyCode: "UYU", kind: "loan" } as Debt;

beforeEach(() => {
  saved.length = 0;
  pendingIds = new Set();
  vi.clearAllMocks();
  ensureInterestCategory.mockResolvedValue({ id: "cat-interest" });
  ensureTransactionOnServer.mockResolvedValue(true);
});

const base = { debtCurrency: "UYU", interestCategoryId: "cat-interest", occurredAt: NOW, note: "", locale: "es" as const, rate: null };

describe("planDebtPayment", () => {
  it("splits a 10.000 installment into an 8.000 transfer and a 2.000 interest expense", () => {
    const plan = planDebtPayment({ ...base, source: savings, debtAccount: loan, principal: 800_000n, interest: 200_000n });
    expect(plan.transfer.kind).toBe("transfer");
    expect(plan.transfer.amountExpression).toBe("8000");
    expect(plan.transfer.accountId).toBe("sav");
    expect(plan.transfer.counterAccountId).toBe("loan");
    expect(plan.interestExpense?.kind).toBe("expense");
    expect(plan.interestExpense?.amountExpression).toBe("2000");
    expect(plan.interestExpense?.categoryId).toBe("cat-interest");
    expect(plan.sourceDebit).toBe(1_000_000n);
    expect(plan.insufficientFunds).toBe(false);
    // La transferencia es estructural: no entra en presupuestos ni en "gasto".
    expect(classifyConsumption({ kind: plan.transfer.kind === "transfer" ? "transfer" : "expense", amountBase: 800_000n }).bucket).toBe("structural");
  });

  it("has no expense when there is no interest", () => {
    expect(planDebtPayment({ ...base, source: savings, debtAccount: loan, principal: 800_000n, interest: 0n }).interestExpense).toBeNull();
  });

  it("blocks when the liquidity account cannot cover capital + interest", () => {
    const poor = account({ id: "poor", kind: "cash", currentBalance: 900_000n });
    const plan = planDebtPayment({ ...base, source: poor, debtAccount: loan, principal: 800_000n, interest: 200_000n });
    expect(plan.insufficientFunds).toBe(true);
  });

  it("stays pending (no rate 1, no block) across currencies without a quote", () => {
    const usdLoan = account({ id: "usd-loan", kind: "loan", currencyCode: "USD", currentBalance: -100_000n });
    const plan = planDebtPayment({ ...base, debtCurrency: "USD", source: savings, debtAccount: usdLoan, principal: 50_000n, interest: 5_000n });
    expect(plan.fxPending).toBe(true);
    expect(plan.transfer.counterFxRateOverride).toBeNull();
    expect(plan.interestExpense?.captureFxRateOverride).toBeNull();
    expect(plan.sourceDebit).toBeNull();
    expect(plan.insufficientFunds).toBe(false);
  });

  it("payDebt refuses to pay across currencies without a rate (never lowers the debt with the source at 0)", async () => {
    const usdLoan = account({ id: "usd-loan", kind: "loan", currencyCode: "USD", currentBalance: -100_000n });
    const usdDebt = { id: "debt-usd", currencyCode: "USD", kind: "loan" } as Debt;
    await expect(
      payDebt({ household, userId: "u", debt: usdDebt, debtAccount: usdLoan, source: savings, principal: 50_000n, interest: 0n, rate: null, scheduleIds: ["s1"], note: "", interestCategoryLabel: "Intereses", locale: "es" })
    ).rejects.toBeInstanceOf(PayDebtError);
    expect(saved).toHaveLength(0);
    expect(markInstallmentPaid).not.toHaveBeenCalled();
  });

  it("uses the typed rate for both movements across currencies", () => {
    const usdLoan = account({ id: "usd-loan", kind: "loan", currencyCode: "USD", currentBalance: -100_000n });
    // 1 UYU = 0,025 USD  →  40 UYU por USD
    const rate = 25_000_000_000n; // 0,025 en escala 1e12
    const plan = planDebtPayment({ ...base, debtCurrency: "USD", source: savings, debtAccount: usdLoan, principal: 10_000n, interest: 0n, rate });
    expect(plan.transfer.counterFxRateOverride).toBe(rate);
    expect(plan.fxPending).toBe(false);
    expect(plan.sourceDebit).toBe(400_000n); // 100,00 USD → 4.000,00 UYU
  });
});

describe("payDebt", () => {
  it("leaves liquidity at -10.000 net and the loan at -0 after paying the installment", async () => {
    const result = await payDebt({ household, userId: "u", debt, debtAccount: loan, source: savings, principal: 800_000n, interest: 200_000n, rate: null, scheduleIds: ["s1"], note: "", interestCategoryLabel: "Intereses", locale: "es" });
    const effects = saved.flatMap((s) => computeTransactionEffects(s.row));
    const net = (id: string) => effects.filter((e) => e.accountId === id).reduce((sum, e) => sum + e.delta, 0n);
    expect(net("sav")).toBe(-1_000_000n);
    expect(net("loan")).toBe(800_000n);
    expect(result.interestTransaction?.kind).toBe("expense");
    expect(markInstallmentPaid).toHaveBeenCalledWith("s1", result.transfer.id);
  });

  it("refuses to save anything with insufficient liquidity", async () => {
    const poor = account({ id: "poor", kind: "cash", currentBalance: 10n });
    await expect(payDebt({ household, userId: "u", debt, debtAccount: loan, source: poor, principal: 800_000n, interest: 0n, rate: null, scheduleIds: [], note: "", interestCategoryLabel: "Intereses", locale: "es" })).rejects.toBeInstanceOf(PayDebtError);
    expect(saveDraftAsTransaction).not.toHaveBeenCalled();
  });

  it("does not create the interest category when there is no interest", async () => {
    await payDebt({ household, userId: "u", debt, debtAccount: loan, source: savings, principal: 800_000n, interest: 0n, rate: null, scheduleIds: [], note: "", interestCategoryLabel: "Intereses", locale: "es" });
    expect(ensureInterestCategory).not.toHaveBeenCalled();
    expect(saved).toHaveLength(1);
  });

  it("settling marks every installment through the transfer id", async () => {
    await payDebt({ household, userId: "u", debt, debtAccount: loan, source: savings, principal: 800_000n, interest: 0n, rate: null, scheduleIds: ["s1", "s2", "s3"], note: "", interestCategoryLabel: "Intereses", locale: "es" });
    expect(markInstallmentPaid.mock.calls.map((c) => c[0])).toEqual(["s1", "s2", "s3"]);
  });

  it("defers the link (no error) when the transfer is not on the server yet", async () => {
    ensureTransactionOnServer.mockResolvedValue(false);
    const result = await payDebt({ household, userId: "u", debt, debtAccount: loan, source: savings, principal: 800_000n, interest: 0n, rate: null, scheduleIds: ["s1"], note: "", interestCategoryLabel: "Intereses", locale: "es" });
    expect(result.linkPending).toBe(true);
    expect(markInstallmentPaid).not.toHaveBeenCalled();
  });
});

describe("payDebt guards", () => {
  const pay = (over: Partial<Parameters<typeof payDebt>[0]> = {}) =>
    payDebt({ household, userId: "u", debt, debtAccount: loan, source: savings, principal: 800_000n, interest: 0n, rate: null, scheduleIds: ["s1"], note: "", interestCategoryLabel: "Intereses", locale: "es", ...over });

  it("rejects a payable account as the debt account (it is paid through payLiabilityAccount, #071)", async () => {
    const payable = account({ id: "pay", kind: "payable", currentBalance: -500_000n });
    await expect(pay({ debtAccount: payable })).rejects.toBeInstanceOf(PayDebtError);
    expect(saveDraftAsTransaction).not.toHaveBeenCalled();
  });

  it("addToDebt rejects a payable account as the debt account", async () => {
    const payable = account({ id: "pay", kind: "payable", currentBalance: -500_000n });
    await expect(addToDebt({ household, userId: "u", debtAccount: payable, target: savings, amount: 1n, rate: null, occurredAt: NOW, note: "", locale: "es" })).rejects.toBeInstanceOf(PayDebtError);
  });

  it("does not pay an installment that already has a pending link", async () => {
    pendingIds = new Set(["s1"]);
    await expect(pay()).rejects.toBeInstanceOf(PayDebtError);
    expect(saveDraftAsTransaction).not.toHaveBeenCalled();
  });

  it("rejects a principal above what the loan account owes (installment or free payment)", async () => {
    await expect(pay({ principal: 8_000_001n })).rejects.toBeInstanceOf(PayDebtError);
    await expect(pay({ principal: 9_000_000n, scheduleIds: [] })).rejects.toBeInstanceOf(PayDebtError);
    expect(saveDraftAsTransaction).not.toHaveBeenCalled();
  });

  it("does not create the interest category when funds are insufficient", async () => {
    const poor = account({ id: "poor", kind: "cash", currentBalance: 10n });
    await expect(pay({ source: poor, interest: 100n })).rejects.toBeInstanceOf(PayDebtError);
    expect(ensureInterestCategory).not.toHaveBeenCalled();
  });

  it("reports the interest failure without throwing or duplicating the principal", async () => {
    saveDraftAsTransaction.mockImplementationOnce(async (a) => {
      const { draft, account: acc, counterAccount } = a as { draft: CaptureDraft; account: AccountRow; counterAccount?: AccountRow };
      const row = { id: "tx-principal", kind: draft.kind, accountId: acc.id, counterAccountId: counterAccount?.id ?? null, amount: 800_000n, counterAmount: 800_000n, amountBase: 800_000n } as unknown as TransactionRow;
      saved.push({ draft, row });
      return row;
    });
    saveDraftAsTransaction.mockRejectedValueOnce(new Error("dexie down"));
    const result = await pay({ interest: 200_000n });
    expect(result.interestFailed).toBe(true);
    expect(result.interestTransaction).toBeNull();
    expect(saved.filter((s) => s.draft.kind === "transfer")).toHaveLength(1);
    // La cuota igual queda marcada con la transferencia ya guardada.
    expect(markInstallmentPaid).toHaveBeenCalledWith("s1", "tx-principal");
  });
});

describe("payDebt después de guardar el capital", () => {
  const pay = () =>
    payDebt({ household, userId: "u", debt, debtAccount: loan, source: savings, principal: 800_000n, interest: 0n, rate: null, scheduleIds: ["s1"], note: "", interestCategoryLabel: "Intereses", locale: "es" });

  it("un fallo al vincular la cuota no tira: queda como vínculo pendiente, sin duplicar el capital", async () => {
    ensureTransactionOnServer.mockRejectedValueOnce(new Error("red caída"));
    const result = await pay();
    expect(result.linkPending).toBe(true);
    expect(saved.filter((s) => s.draft.kind === "transfer")).toHaveLength(1);
  });
});

describe("isDebtAccountSettled", () => {
  it("is true when the principal paid brings the loan to 0", () => {
    expect(isDebtAccountSettled(loan, 8_000_000n)).toBe(true);
    expect(isDebtAccountSettled(loan, 7_999_999n)).toBe(false);
  });
});

describe("add to debt", () => {
  const target = account({ id: "cash", kind: "cash", currentBalance: 0n });
  it("is a loan -> account transfer that raises the outstanding without touching capital", async () => {
    const draft = planAddToDebt({ debtAccount: loan, target, amount: 200_000n, rate: null, occurredAt: NOW, note: "", locale: "es" });
    expect(draft.kind).toBe("transfer");
    expect(draft.accountId).toBe("loan");
    expect(draft.counterAccountId).toBe("cash");
    const tx = await addToDebt({ household, userId: "u", debtAccount: loan, target, amount: 200_000n, rate: null, occurredAt: NOW, note: "", locale: "es" });
    const effects = computeTransactionEffects(tx);
    expect(effects.find((e) => e.accountId === "loan")?.delta).toBe(-200_000n);
    expect(effects.find((e) => e.accountId === "cash")?.delta).toBe(200_000n);
  });
  it("rejects a liability as target and non-positive amounts", async () => {
    await expect(addToDebt({ household, userId: "u", debtAccount: loan, target: account({ id: "c2", kind: "credit_card" }), amount: 1n, rate: null, occurredAt: NOW, note: "", locale: "es" })).rejects.toBeInstanceOf(PayDebtError);
    await expect(addToDebt({ household, userId: "u", debtAccount: loan, target, amount: 0n, rate: null, occurredAt: NOW, note: "", locale: "es" })).rejects.toBeInstanceOf(PayDebtError);
  });
});
