import { describe, expect, it } from "vitest";
import type { AccountRow, TransactionRow } from "@/lib/db/schema";
import {
  buildIncomeDraftForShortfall,
  checkDraftFunds,
  checkFunds,
  fundsCheckBlocks,
  computeFundsShortfall,
  pickAlternativeAccount,
  resolveFundsActions,
  resolveFundsMessage,
} from "./insufficient-funds";
import type { CaptureDraft } from "@/stores/capture-draft-store";

function account(over: Partial<AccountRow> & { id: string }): AccountRow {
  return {
    name: over.id,
    kind: "checking",
    currencyCode: "UYU",
    currentBalance: 0n,
    archivedAt: null,
    sortOrder: 0,
    ...over,
  } as AccountRow;
}

describe("computeFundsShortfall", () => {
  it("devuelve null si el saldo alcanza (incluido el justo)", () => {
    expect(computeFundsShortfall({ debit: 500n, available: 500n })).toBeNull();
    expect(computeFundsShortfall({ debit: 500n, available: 900n })).toBeNull();
  });

  it("saldo parcial: faltante = débito - disponible", () => {
    expect(computeFundsShortfall({ debit: 1200000n, available: 824000n })).toEqual({ available: 824000n, shortfall: 376000n, isEmpty: false });
  });

  it("sin saldo: el faltante es el débito completo", () => {
    expect(computeFundsShortfall({ debit: 500n, available: 0n })).toEqual({ available: 0n, shortfall: 500n, isEmpty: true });
  });

  it("un saldo negativo viejo se trata como cero, nunca se muestra un disponible negativo", () => {
    expect(computeFundsShortfall({ debit: 500n, available: -300n })).toEqual({ available: 0n, shortfall: 500n, isEmpty: true });
  });

  it("un débito en cero no dispara el aviso", () => {
    expect(computeFundsShortfall({ debit: 0n, available: 0n })).toBeNull();
  });
});

describe("pickAlternativeAccount", () => {
  const current = account({ id: "itau", currentBalance: 100n });
  const tx = (accountId: string, createdAt: string) => ({ accountId, createdAt }) as Pick<TransactionRow, "accountId" | "createdAt">;

  it("elige otra cuenta de la misma moneda con saldo suficiente", () => {
    const prex = account({ id: "prex", currentBalance: 5000n });
    expect(pickAlternativeAccount({ accounts: [current, prex], current, debit: 1000n, transactions: [], now: new Date("2026-12-02") })?.id).toBe("prex");
  });

  it("descarta otra moneda, archivadas, pasivos, la misma cuenta y las que no alcanzan", () => {
    const accounts = [
      current,
      account({ id: "usd", currencyCode: "USD", currentBalance: 99999n }),
      account({ id: "old", currentBalance: 99999n, archivedAt: "2026-01-01T00:00:00Z" }),
      account({ id: "card", kind: "credit_card", currentBalance: 99999n }),
      account({ id: "poor", currentBalance: 999n }),
    ];
    expect(pickAlternativeAccount({ accounts, current, debit: 1000n, transactions: [], now: new Date("2026-12-02") })).toBeNull();
  });

  it("con varias candidatas gana la de uso más reciente", () => {
    const a = account({ id: "a", currentBalance: 5000n, sortOrder: 1 });
    const b = account({ id: "b", currentBalance: 5000n, sortOrder: 2 });
    const transactions = [tx("b", "2026-11-30T00:00:00Z"), tx("a", "2026-11-01T00:00:00Z")];
    expect(pickAlternativeAccount({ accounts: [current, a, b], current, debit: 1000n, transactions, now: new Date("2026-12-02") })?.id).toBe("b");
  });
});

describe("resolveFundsActions", () => {
  it("desbloqueado: ofrece las tres salidas, la alternativa solo si existe", () => {
    expect(resolveFundsActions({ locked: false, hasAlternative: true })).toEqual({ addIncome: true, adjustBalance: true, useAccount: true, setRate: false });
    expect(resolveFundsActions({ locked: false, hasAlternative: false })).toEqual({ addIncome: true, adjustBalance: true, useAccount: false, setRate: false });
  });

  it("con PIN bloqueado queda solo Cargar ingreso", () => {
    expect(resolveFundsActions({ locked: true, hasAlternative: true })).toEqual({ addIncome: true, adjustBalance: false, useAccount: false, setRate: false });
  });
});

describe("resolveFundsMessage", () => {
  const base = { empty: false, converted: false };
  it("elige la variante según saldo y moneda", () => {
    expect(resolveFundsMessage({ ...base, locked: false })).toBe("partial");
    expect(resolveFundsMessage({ empty: true, converted: false, locked: false })).toBe("empty");
    expect(resolveFundsMessage({ empty: false, converted: true, locked: false })).toBe("partialConverted");
    expect(resolveFundsMessage({ empty: true, converted: true, locked: false })).toBe("emptyConverted");
  });
  it("con PIN bloqueado nunca usa una variante con cifras", () => {
    expect(resolveFundsMessage({ empty: true, converted: true, locked: true })).toBe("locked");
  });
});

describe("buildIncomeDraftForShortfall", () => {
  const parked = {
    kind: "expense",
    amountExpression: "12000",
    currency: "UYU",
    accountId: "itau",
    categoryId: "cat",
    occurredAt: "2026-12-01T12:00:00.000Z",
    note: "nota",
    burstMode: true,
    burstCount: 2,
  } as CaptureDraft;

  it("pasa a ingreso en la cuenta, con el faltante y la fecha del gasto, sin categoría ni ráfaga", () => {
    const next = buildIncomeDraftForShortfall({ parked, accountId: "itau", amountExpression: "3760" });
    expect(next.kind).toBe("income");
    expect(next.accountId).toBe("itau");
    expect(next.amountExpression).toBe("3760");
    expect(next.currency).toBe("");
    expect(next.categoryId).toBeNull();
    expect(next.occurredAt).toBe(parked.occurredAt);
    expect(next.note).toBe("");
    expect(next.burstMode).toBe(false);
  });

  it("#018: el ingreso que cubre el gasto arranca con la tasa de tarjeta (captureRateScope 'card'), aunque el gasto hubiera pedido la habitual", () => {
    const next = buildIncomeDraftForShortfall({ parked: { ...parked, captureRateScope: "market" }, accountId: "itau", amountExpression: "3760" });
    expect(next.captureRateScope).toBe("card");
  });

  it("sin faltante prefijado (PIN bloqueado) el monto queda vacío", () => {
    expect(buildIncomeDraftForShortfall({ parked, accountId: "itau", amountExpression: "" }).amountExpression).toBe("");
  });
});

describe("#057 checkFunds", () => {
  it("corto: devuelve el débito y el faltante", () => {
    expect(checkFunds({ debit: 500n, available: 200n, hasAmount: true })).toEqual({ status: "short", debit: 500n, shortfall: { available: 200n, shortfall: 300n, isEmpty: false } });
  });

  it("saldo justo alcanza", () => {
    expect(checkFunds({ debit: 500n, available: 500n, hasAmount: true })).toBeNull();
  });

  it("sin tasa y saldo en 0 o negativo: no alcanza con ninguna tasa", () => {
    expect(checkFunds({ debit: null, available: 0n, hasAmount: true })).toEqual({ status: "emptyNoRate" });
    expect(checkFunds({ debit: null, available: -1n, hasAmount: true })).toEqual({ status: "emptyNoRate" });
  });

  it("sin tasa y con saldo: no se puede saber", () => {
    expect(checkFunds({ debit: null, available: 1n, hasAmount: true })).toEqual({ status: "unknownNoRate" });
  });

  it("sin monto no hay nada que avisar", () => {
    expect(checkFunds({ debit: null, available: 0n, hasAmount: false })).toBeNull();
    expect(checkFunds({ debit: 0n, available: -5n, hasAmount: false })).toBeNull();
  });

  it("solo short y emptyNoRate bloquean", () => {
    expect(fundsCheckBlocks(checkFunds({ debit: 2n, available: 1n, hasAmount: true }))).toBe(true);
    expect(fundsCheckBlocks({ status: "emptyNoRate" })).toBe(true);
    expect(fundsCheckBlocks({ status: "unknownNoRate" })).toBe(false);
    expect(fundsCheckBlocks(null)).toBe(false);
  });
});

describe("#057 pickAlternativeAccount con currency", () => {
  it("busca en la moneda del monto, no en la de la cuenta actual", () => {
    const current = account({ id: "usd", currencyCode: "USD" });
    const otherUsd = account({ id: "usd2", currencyCode: "USD", currentBalance: 99999n });
    const uyu = account({ id: "uyu", currentBalance: 5000n });
    const input = { accounts: [current, otherUsd, uyu], current, debit: 1000n, transactions: [], now: new Date("2026-12-02") };
    expect(pickAlternativeAccount({ ...input, currency: "UYU" })?.id).toBe("uyu");
    expect(pickAlternativeAccount(input)?.id).toBe("usd2");
  });
});

describe("#057 estados sin cotización", () => {
  it("emptyNoRate ofrece las salidas de siempre; unknownNoRate, cargar la tasa y usar otra cuenta", () => {
    expect(resolveFundsActions({ locked: false, hasAlternative: true, status: "emptyNoRate" })).toEqual({ addIncome: true, adjustBalance: true, useAccount: true, setRate: false });
    expect(resolveFundsActions({ locked: false, hasAlternative: true, status: "unknownNoRate" })).toEqual({ addIncome: false, adjustBalance: false, useAccount: true, setRate: true });
  });

  it("con PIN bloqueado no ofrece ajustar ni otra cuenta", () => {
    expect(resolveFundsActions({ locked: true, hasAlternative: true, status: "emptyNoRate" })).toEqual({ addIncome: true, adjustBalance: false, useAccount: false, setRate: false });
    expect(resolveFundsActions({ locked: true, hasAlternative: true, status: "unknownNoRate" })).toEqual({ addIncome: false, adjustBalance: false, useAccount: false, setRate: true });
  });

  it("mensajes", () => {
    const base = { empty: false, converted: true, locked: false };
    expect(resolveFundsMessage({ ...base, status: "emptyNoRate" })).toBe("emptyNoRate");
    expect(resolveFundsMessage({ ...base, status: "unknownNoRate" })).toBe("unknownNoRate");
    expect(resolveFundsMessage({ ...base, status: "emptyNoRate", locked: true })).toBe("locked");
    // Bloqueado no se afirma "no alcanza" si ni siquiera se sabe; el texto no lleva cifras.
    expect(resolveFundsMessage({ ...base, status: "unknownNoRate", locked: true })).toBe("unknownNoRate");
  });
});

describe("#057 buildIncomeDraftForShortfall desde una transferencia anclada", () => {
  it("limpia destino, pin y tasas", () => {
    const parked = {
      kind: "transfer",
      amountExpression: "100",
      currency: "USD",
      accountId: "itau",
      counterAccountId: "card",
      counterFxRateOverride: 5n,
      captureFxRateOverride: 7n,
      amountPinnedTo: "counterAccount",
    } as CaptureDraft;
    expect(buildIncomeDraftForShortfall({ parked, accountId: "itau", amountExpression: "40" })).toMatchObject({
      kind: "income",
      accountId: "itau",
      amountExpression: "40",
      currency: "",
      counterAccountId: null,
      counterFxRateOverride: null,
      captureFxRateOverride: null,
      amountPinnedTo: "account",
    });
  });
});

describe("#057 checkDraftFunds", () => {
  const source = account({ id: "src", currentBalance: 1000n });
  const dest = account({ id: "dst" });
  const draft = (over: Partial<CaptureDraft>) =>
    ({ kind: "expense", amountExpression: "50", currency: "", amountPinnedTo: "account", counterFxRateOverride: null, captureFxRateOverride: null, ...over }) as CaptureDraft;
  const check = (d: CaptureDraft, acc = source, counter?: AccountRow) =>
    checkDraftFunds({ draft: d, account: acc, counterAccount: counter, transferRate: null, captureRate: null, numberLocale: "es-UY" });

  it("gasto y transferencia que superan el saldo", () => {
    expect(check(draft({}))).toMatchObject({ status: "short", debit: 5000n });
    expect(check(draft({ kind: "transfer" }), source, dest)).toMatchObject({ status: "short", debit: 5000n });
  });

  it("los pasivos y los ingresos no se chequean", () => {
    const loan = account({ id: "loan", kind: "loan" });
    expect(check(draft({ kind: "transfer" }), loan, dest)).toBeNull();
    expect(check(draft({}), loan)).toBeNull();
    expect(check(draft({ kind: "income" }))).toBeNull();
  });

  it("anclada al destino sin tasa: compara solo contra 0", () => {
    const usd = account({ id: "usd", currencyCode: "USD" });
    const pinned = draft({ kind: "transfer", amountPinnedTo: "counterAccount" });
    expect(check(pinned, usd, dest)).toEqual({ status: "emptyNoRate" });
    expect(check(pinned, { ...usd, currentBalance: 1n }, dest)).toEqual({ status: "unknownNoRate" });
  });
});
