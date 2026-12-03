import { describe, expect, it } from "vitest";
import type { AccountRow, TransactionRow } from "@/lib/db/schema";
import {
  buildIncomeDraftForShortfall,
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
    expect(resolveFundsActions({ locked: false, hasAlternative: true })).toEqual({ addIncome: true, adjustBalance: true, useAccount: true });
    expect(resolveFundsActions({ locked: false, hasAlternative: false })).toEqual({ addIncome: true, adjustBalance: true, useAccount: false });
  });

  it("con PIN bloqueado queda solo Cargar ingreso", () => {
    expect(resolveFundsActions({ locked: true, hasAlternative: true })).toEqual({ addIncome: true, adjustBalance: false, useAccount: false });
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
