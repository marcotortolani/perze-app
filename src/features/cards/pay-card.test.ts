import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db/client";
import type { AccountRow, HouseholdRow, TransactionRow } from "@/lib/db/schema";
import type { CardStatement } from "@/lib/repos/card-statements-repo";
import type { Debt, DebtScheduleItem } from "@/lib/repos/debts-repo";

// Repos solo-Supabase y el guardado local se mockean: lo que se prueba acá es
// el ORDEN y la decisión (cuándo se apunta a la transacción), no las capas.
const saveDraftAsTransaction = vi.fn();
const resolveFxForAccountCurrency = vi.fn();
const transactionsCreate = vi.fn();
const ensureCurrentCycle = vi.fn();
const markPaid = vi.fn();
const listSchedule = vi.fn();
const markInstallmentPaid = vi.fn();
const ensureTransactionOnServer = vi.fn();

vi.mock("@/features/capture/save-transaction", () => ({
  saveDraftAsTransaction: (...a: unknown[]) => saveDraftAsTransaction(...a),
  resolveFxForAccountCurrency: (...a: unknown[]) => resolveFxForAccountCurrency(...a),
}));
vi.mock("@/lib/repos/transactions-repo", () => ({ transactionsRepo: { create: (...a: unknown[]) => transactionsCreate(...a) } }));
vi.mock("@/lib/repos/card-statements-repo", () => ({
  cardStatementsRepo: { ensureCurrentCycle: (...a: unknown[]) => ensureCurrentCycle(...a), markPaid: (...a: unknown[]) => markPaid(...a) },
}));
vi.mock("@/lib/repos/debts-repo", () => ({
  debtsRepo: { listSchedule: (...a: unknown[]) => listSchedule(...a), markInstallmentPaid: (...a: unknown[]) => markInstallmentPaid(...a) },
}));
vi.mock("@/lib/offline/ensure-on-server", () => ({ ensureTransactionOnServer: (...a: unknown[]) => ensureTransactionOnServer(...a) }));

import { payCard, type PayCardParams } from "./pay-card";
import { pendingCardLinkKey, processPendingCardLinks, type PendingCardLink } from "./pending-card-links";

const NOW = "2026-07-27T12:00:00.000Z";

const household: HouseholdRow = {
  id: "hh-1",
  name: "Casa",
  baseCurrency: "UYU",
  baseCountry: "UY",
  periodStartDay: 1,
  weekStart: 1,
  enabledModules: [],
  settings: {},
  createdBy: "user-1",
  createdAt: NOW,
  updatedAt: NOW,
  clientRev: 1,
  purgedAt: null,
};

function account(overrides: Partial<AccountRow>): AccountRow {
  return {
    id: "acc",
    householdId: "hh-1",
    ownerId: "user-1",
    name: "Cuenta",
    kind: "cash",
    institutionId: null,
    countryCode: "UY",
    currencyCode: "UYU",
    openingBalance: 0n,
    openingDate: null,
    currentBalance: 0n,
    creditLimit: null,
    statementDay: 20,
    dueDay: 5,
    accountGroupId: null,
    interestRate: null,
    termMonths: null,
    includeInNetWorth: true,
    visibility: "household",
    color: null,
    icon: null,
    sortOrder: 0,
    archivedAt: null,
    createdBy: "user-1",
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    clientRev: 1,
    ...overrides,
  };
}

const card = account({ id: "card-1", kind: "credit_card", name: "Tarjeta" });
const source = account({ id: "src-1", kind: "cash", name: "Efectivo" });

function tx(id: string, overrides: Partial<TransactionRow> = {}): TransactionRow {
  return {
    id,
    householdId: "hh-1",
    createdBy: "user-1",
    kind: "transfer",
    occurredAt: NOW,
    accountId: "src-1",
    counterAccountId: "card-1",
    amount: 50_000n,
    currencyCode: "UYU",
    originalAmount: null,
    originalCurrency: null,
    originalRate: null,
    fxRate: null,
    fxSource: "identity",
    fxProvider: null,
    fxQuoteKind: null,
    fxResolvedAt: null,
    amountBase: null,
    counterAmount: null,
    counterCurrencyCode: null,
    counterFxRate: null,
    categoryId: null,
    payeeId: null,
    note: null,
    attachments: [],
    location: null,
    tradeId: null,
    invoiceId: null,
    invoiceLeg: null,
    source: "manual",
    syncState: "ok",
    syncError: null,
    status: "cleared",
    visibility: "household",
    recurringId: null,
    recurringOccurrenceDate: null,
    installmentGroupId: null,
    installmentNumber: null,
    installmentTotal: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    clientRev: 1,
    ...overrides,
  };
}

const statement: CardStatement = {
  id: "st-1",
  accountId: "card-1",
  periodStart: "2026-06-21",
  periodEnd: "2026-07-20",
  closingDate: "2026-07-20",
  dueDate: "2026-08-05",
  statementBalance: 50_000n,
  minimumPayment: null,
  currencyCode: "UYU",
  paidAmount: 0n,
  status: "closed",
  settlementTransactionId: null,
  projectionStatus: "confirmed",
};

const plan: Debt = {
  id: "debt-1",
  householdId: "hh-1",
  accountId: "card-1",
  kind: "installment_plan",
  name: "Notebook",
  principal: 120_000n,
  currencyCode: "UYU",
  interestRate: null,
  termMonths: 12,
  startDate: "2026-01-01",
  counterpart: null,
  direction: "owe",
  originTransactionId: null,
  installmentCount: 12,
  amortizationSystem: "none",
  createdBy: "user-1",
};

const dueInstallment: DebtScheduleItem = { id: "sch-1", debtId: "debt-1", dueDate: "2026-07-10", number: 7, principalAmount: 10_000n, interestAmount: 0n, paidAt: null, transactionId: null };

function params(overrides: Partial<PayCardParams> = {}): PayCardParams {
  return {
    household,
    userId: "user-1",
    card,
    cardGroup: null,
    source,
    amountExpression: "500",
    numberLocale: "es-UY",
    installmentDebts: [plan],
    adjustmentNote: "Ajuste de conciliación",
    ...overrides,
  };
}

/** PostgREST error por FK — la transacción todavía no existe en el servidor. */
const fkViolation = { code: "23503", message: "insert or update on table violates foreign key constraint" };

describe("payCard — vínculo del resumen y las cuotas con la transferencia", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-paycard-${crypto.randomUUID()}`);
    for (const m of [saveDraftAsTransaction, resolveFxForAccountCurrency, transactionsCreate, ensureCurrentCycle, markPaid, listSchedule, markInstallmentPaid, ensureTransactionOnServer]) m.mockReset();
    saveDraftAsTransaction.mockResolvedValue(tx("tx-pay"));
    resolveFxForAccountCurrency.mockResolvedValue({ fxRate: null, fxSource: "pending", fxProvider: null, fxQuoteKind: null, fxResolvedAt: null, amountBase: null });
    transactionsCreate.mockResolvedValue(tx("tx-adj", { kind: "adjustment" }));
    ensureCurrentCycle.mockResolvedValue(statement);
    listSchedule.mockResolvedValue([dueInstallment]);
    markPaid.mockResolvedValue(statement);
    markInstallmentPaid.mockResolvedValue(undefined);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("(a) con ensure=true marca el resumen y las cuotas con el id de la transferencia", async () => {
    ensureTransactionOnServer.mockResolvedValue(true);

    const result = await payCard(params());

    expect(ensureTransactionOnServer).toHaveBeenCalledWith("tx-pay");
    expect(markPaid).toHaveBeenCalledWith("st-1", 50_000n, "tx-pay", false);
    expect(markInstallmentPaid).toHaveBeenCalledWith("sch-1", "tx-pay");
    expect(result.linkPending).toBe(false);
    expect(await getDb().meta.get(pendingCardLinkKey("tx-pay"))).toBeUndefined();
  });

  it("#018: el borrador del pago trae captureRateScope 'card' y una transferencia nunca escribe tasa de tarjeta", async () => {
    await payCard(params());
    const call = saveDraftAsTransaction.mock.calls[0]?.[0] as { draft: { captureRateScope: string; kind: string } };
    expect(call.draft.captureRateScope).toBe("card");
    expect(call.draft.kind).toBe("transfer");
  });

  it("(b) con ensure=false no tira, crea el ajuste y deja el vínculo pendiente sin llamar a Supabase", async () => {
    ensureTransactionOnServer.mockResolvedValue(false);

    const result = await payCard(params({ declareSettled: true, reconciliationDelta: 1_500n }));

    expect(result.linkPending).toBe(true);
    expect(result.adjustment).not.toBeNull();
    expect(transactionsCreate).toHaveBeenCalledTimes(1);
    expect(transactionsCreate.mock.calls[0]?.[0]).toMatchObject({ kind: "adjustment", accountId: "card-1", amount: 1_500n });
    expect(markPaid).not.toHaveBeenCalled();
    expect(markInstallmentPaid).not.toHaveBeenCalled();

    const pending = (await getDb().meta.get(pendingCardLinkKey("tx-pay")))?.value as PendingCardLink;
    expect(pending).toMatchObject({ statementId: "st-1", transactionId: "tx-pay", appliedToCard: 50_000n, declareSettled: true, statementLinked: false, installmentPlanIds: ["debt-1"] });
  });

  it("(c) nunca crea dos transferencias, ni con el vínculo pendiente ni al procesarlo", async () => {
    ensureTransactionOnServer.mockResolvedValue(false);

    await payCard(params());
    await processPendingCardLinks();

    expect(saveDraftAsTransaction).toHaveBeenCalledTimes(1);
  });

  it("(d) procesar el vínculo pendiente llama a markPaid con el id correcto y lo borra", async () => {
    ensureTransactionOnServer.mockResolvedValue(false);
    await payCard(params());

    // Mientras la transferencia no subió, el sync no intenta vincular (sería otro 23503).
    await processPendingCardLinks();
    expect(markPaid).not.toHaveBeenCalled();
    expect(await getDb().meta.get(pendingCardLinkKey("tx-pay"))).toBeDefined();

    // Ya en el servidor: el próximo ciclo completa el vínculo.
    ensureTransactionOnServer.mockResolvedValue(true);
    await processPendingCardLinks();

    expect(markPaid).toHaveBeenCalledWith("st-1", 50_000n, "tx-pay", false);
    expect(markInstallmentPaid).toHaveBeenCalledWith("sch-1", "tx-pay");
    expect(await getDb().meta.get(pendingCardLinkKey("tx-pay"))).toBeUndefined();
  });

  it("bug original: markPaid rechaza 23503 mientras la tx está en el outbox — no tira, queda pendiente y se completa después", async () => {
    // Antes: ensure no existía y markPaid corría enseguida → 23503 → el pago
    // quedaba a medias con la transferencia ya guardada.
    ensureTransactionOnServer.mockResolvedValue(true);
    markPaid.mockRejectedValueOnce(fkViolation);

    const result = await payCard(params());

    expect(result.linkPending).toBe(true);
    expect(saveDraftAsTransaction).toHaveBeenCalledTimes(1);
    expect(await getDb().meta.get(pendingCardLinkKey("tx-pay"))).toBeDefined();

    // El próximo ciclo del sync, con la transacción ya en el servidor.
    await processPendingCardLinks();

    expect(markPaid).toHaveBeenCalledTimes(2);
    expect(markPaid).toHaveBeenLastCalledWith("st-1", 50_000n, "tx-pay", false);
    expect(await getDb().meta.get(pendingCardLinkKey("tx-pay"))).toBeUndefined();
  });

  it("si markPaid sigue fallando el vínculo se conserva para el próximo ciclo", async () => {
    ensureTransactionOnServer.mockResolvedValue(false);
    await payCard(params());
    markPaid.mockRejectedValue(fkViolation);

    await processPendingCardLinks();

    expect(await getDb().meta.get(pendingCardLinkKey("tx-pay"))).toBeDefined();
    expect(markInstallmentPaid).not.toHaveBeenCalled();
  });

  it("markPaid acumula paid_amount: si el resumen ya se marcó y falla una cuota, el reintento NO vuelve a llamarlo", async () => {
    ensureTransactionOnServer.mockResolvedValue(true);
    markInstallmentPaid.mockRejectedValueOnce(fkViolation);

    const result = await payCard(params());
    expect(result.linkPending).toBe(true);
    expect(markPaid).toHaveBeenCalledTimes(1);

    await processPendingCardLinks();

    expect(markPaid).toHaveBeenCalledTimes(1);
    expect(markInstallmentPaid).toHaveBeenCalledTimes(2);
    expect(await getDb().meta.get(pendingCardLinkKey("tx-pay"))).toBeUndefined();
  });

  it("sin resumen del ciclo no hay nada que vincular", async () => {
    ensureCurrentCycle.mockResolvedValue(null);

    const result = await payCard(params());

    expect(result.linkPending).toBe(false);
    expect(ensureTransactionOnServer).not.toHaveBeenCalled();
    expect(markPaid).not.toHaveBeenCalled();
  });
});
