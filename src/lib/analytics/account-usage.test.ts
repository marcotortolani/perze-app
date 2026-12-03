import { describe, expect, it } from "vitest";
import { countAccountUsage, lastCaptureCurrencyFor, lastUsedAccount, rankAccountsByUsage, rankRecentAccountsByUsage } from "./account-usage";
import type { AccountRow, TransactionRow } from "@/lib/db/schema";

type Tx = Pick<TransactionRow, "accountId" | "createdAt">;

function tx(accountId: string, createdAt: string): Tx {
  return { accountId, createdAt };
}

function account(id: string, sortOrder: number, extra: Partial<AccountRow> = {}): AccountRow {
  return {
    id,
    householdId: "hh-1",
    ownerId: "user-1",
    name: id,
    kind: "checking",
    institutionId: null,
    countryCode: null,
    currencyCode: "UYU",
    openingBalance: 0n,
    openingDate: null,
    currentBalance: 0n,
    creditLimit: null,
    statementDay: null,
    dueDay: null,
    accountGroupId: null,
    interestRate: null,
    termMonths: null,
    includeInNetWorth: true,
    visibility: "household",
    color: null,
    icon: null,
    sortOrder,
    archivedAt: null,
    createdBy: "user-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    deletedAt: null,
    clientRev: 1,
    ...extra,
  };
}

describe("countAccountUsage", () => {
  it("cuenta ocurrencias por cuenta", () => {
    const usage = countAccountUsage([tx("a", "2026-07-01T00:00:00.000Z"), tx("a", "2026-07-02T00:00:00.000Z"), tx("b", "2026-07-01T00:00:00.000Z")]);
    expect(usage[0]).toMatchObject({ accountId: "a", count: 2 });
  });

  it("a igual conteo, desempata por creación más reciente", () => {
    const usage = countAccountUsage([tx("a", "2026-01-01T00:00:00.000Z"), tx("b", "2026-07-10T00:00:00.000Z")]);
    expect(usage.map((u) => u.accountId)).toEqual(["b", "a"]);
  });

  it("respeta `since`", () => {
    const usage = countAccountUsage([tx("a", "2026-01-01T00:00:00.000Z"), tx("a", "2026-07-01T00:00:00.000Z")], { since: "2026-06-01T00:00:00.000Z" });
    expect(usage[0]).toMatchObject({ count: 1 });
  });
});

describe("rankAccountsByUsage", () => {
  it("excluye cuentas archivadas", () => {
    const accounts = [account("a", 0), account("b", 1, { archivedAt: "2026-01-01T00:00:00.000Z" })];
    const ranked = rankAccountsByUsage(accounts, [{ accountId: "b", count: 5, lastCreatedAt: "2026-07-01T00:00:00.000Z" }], { limit: 5 });
    expect(ranked.map((a) => a.id)).toEqual(["a"]);
  });

  it("rellena por sortOrder cuando no hay suficiente uso", () => {
    const accounts = [account("a", 1), account("b", 0)];
    const ranked = rankAccountsByUsage(accounts, [], { limit: 5 });
    expect(ranked.map((a) => a.id)).toEqual(["b", "a"]);
  });

  it("prioriza uso real sobre sortOrder", () => {
    const accounts = [account("a", 0), account("b", 1)];
    const ranked = rankAccountsByUsage(accounts, [{ accountId: "b", count: 3, lastCreatedAt: "2026-07-01T00:00:00.000Z" }], { limit: 1 });
    expect(ranked.map((a) => a.id)).toEqual(["b"]);
  });
});

describe("rankRecentAccountsByUsage", () => {
  it("cae a histórico completo cuando la ventana de 90 días no alcanza para llenar `limit`", () => {
    const accounts = [account("a", 0), account("b", 1)];
    const now = new Date("2026-08-18T00:00:00.000Z");
    const oldTx = [tx("a", "2026-01-01T00:00:00.000Z")]; // fuera de la ventana de 90 días
    const ranked = rankRecentAccountsByUsage(accounts, oldTx, { limit: 2, now });
    expect(ranked.map((a) => a.id)).toContain("a");
    expect(ranked).toHaveLength(2);
  });
});

describe("lastUsedAccount", () => {
  it("elige la cuenta del movimiento con createdAt más reciente, no occurredAt", () => {
    const accounts = [account("a", 0), account("b", 1)];
    // "b" es el último CARGADO aunque su fecha de ocurrencia sea vieja.
    const txs = [tx("a", "2026-07-01T00:00:00.000Z"), tx("b", "2026-07-15T00:00:00.000Z")];
    expect(lastUsedAccount(accounts, txs)?.id).toBe("b");
  });

  it("ignora una cuenta archivada y cae a la primera activa por sortOrder", () => {
    const accounts = [account("a", 1), account("b", 0, { archivedAt: "2026-01-01T00:00:00.000Z" })];
    const txs = [tx("b", "2026-07-15T00:00:00.000Z")];
    expect(lastUsedAccount(accounts, txs)?.id).toBe("a");
  });

  it("sin movimientos, cae a la primera cuenta activa por sortOrder", () => {
    const accounts = [account("a", 1), account("b", 0)];
    expect(lastUsedAccount(accounts, [])?.id).toBe("b");
  });

  it("sin cuentas activas, devuelve undefined", () => {
    expect(lastUsedAccount([], [])).toBeUndefined();
  });
});

describe("lastCaptureCurrencyFor", () => {
  type CurTx = Parameters<typeof lastCaptureCurrencyFor>[1][number];
  const mk = (extra: Partial<CurTx> & Pick<CurTx, "accountId" | "createdAt">): CurTx => ({
    kind: "expense",
    currencyCode: "USD",
    originalCurrency: null,
    deletedAt: null,
    ...extra,
  });

  it("sin movimientos de la cuenta devuelve null", () => {
    expect(lastCaptureCurrencyFor("a", [])).toBeNull();
    expect(lastCaptureCurrencyFor("a", [mk({ accountId: "b", createdAt: "2026-01-01T00:00:00Z" })])).toBeNull();
  });

  it("usa originalCurrency si existe y currencyCode si no", () => {
    expect(lastCaptureCurrencyFor("a", [mk({ accountId: "a", createdAt: "2026-01-01T00:00:00Z", originalCurrency: "UYU" })])).toBe("UYU");
    expect(lastCaptureCurrencyFor("a", [mk({ accountId: "a", createdAt: "2026-01-01T00:00:00Z" })])).toBe("USD");
  });

  it("es por cuenta", () => {
    const txs = [
      mk({ accountId: "a", createdAt: "2026-01-01T00:00:00Z", originalCurrency: "UYU" }),
      mk({ accountId: "b", createdAt: "2026-02-01T00:00:00Z", currencyCode: "EUR" }),
    ];
    expect(lastCaptureCurrencyFor("a", txs)).toBe("UYU");
    expect(lastCaptureCurrencyFor("b", txs)).toBe("EUR");
  });

  it("gana el createdAt más reciente, sin importar el orden de la lista", () => {
    const txs = [
      mk({ accountId: "a", createdAt: "2026-03-01T00:00:00Z", originalCurrency: "UYU" }),
      mk({ accountId: "a", createdAt: "2026-01-01T00:00:00Z", originalCurrency: "EUR" }),
    ];
    expect(lastCaptureCurrencyFor("a", txs)).toBe("UYU");
  });

  it("ignora transferencias, ajustes, investing y borrados", () => {
    const txs = [
      mk({ accountId: "a", createdAt: "2026-01-01T00:00:00Z", originalCurrency: "UYU" }),
      mk({ accountId: "a", createdAt: "2026-02-01T00:00:00Z", kind: "transfer", currencyCode: "EUR" }),
      mk({ accountId: "a", createdAt: "2026-02-02T00:00:00Z", kind: "adjustment", currencyCode: "EUR" }),
      mk({ accountId: "a", createdAt: "2026-02-03T00:00:00Z", kind: "investing", currencyCode: "EUR" }),
      mk({ accountId: "a", createdAt: "2026-02-04T00:00:00Z", currencyCode: "EUR", deletedAt: "2026-02-05T00:00:00Z" }),
    ];
    expect(lastCaptureCurrencyFor("a", txs)).toBe("UYU");
  });
});

describe("cuentas payable y patas de factura (C02)", () => {
  const payable = account("pay", 0, { kind: "payable" });
  const checking = account("chk", 1);
  const cash = account("cash", 2, { kind: "cash" });

  it("rankAccountsByUsage no incluye payable, ni por uso ni por relleno", () => {
    const ranked = rankAccountsByUsage([payable, checking, cash], [{ accountId: "pay", count: 9, lastCreatedAt: "2026-03-01T00:00:00Z" }], { limit: 5 });
    expect(ranked.map((a) => a.id)).toEqual(["chk", "cash"]);
  });

  it("rankRecentAccountsByUsage no incluye payable", () => {
    const txs = [tx("pay", "2026-03-01T00:00:00Z"), tx("pay", "2026-03-02T00:00:00Z"), tx("cash", "2026-03-03T00:00:00Z")];
    const ranked = rankRecentAccountsByUsage([payable, checking, cash], txs, { limit: 5, now: new Date("2026-03-10T00:00:00Z") });
    expect(ranked.map((a) => a.id)).toEqual(["cash", "chk"]);
  });

  it("lastUsedAccount no devuelve una payable aunque sea la más reciente", () => {
    const txs = [tx("chk", "2026-01-01T00:00:00Z"), tx("pay", "2026-03-01T00:00:00Z")];
    expect(lastUsedAccount([payable, checking], txs)?.id).toBe("chk");
  });

  it("lastUsedAccount ignora los movimientos con invoiceId (las patas)", () => {
    const txs = [{ ...tx("cash", "2026-01-01T00:00:00Z") }, { ...tx("chk", "2026-03-01T00:00:00Z"), invoiceId: "inv-1" }];
    expect(lastUsedAccount([checking, cash], txs)?.id).toBe("cash");
  });

  it("lastUsedAccount cae a la primera gastable por sortOrder cuando solo hay patas", () => {
    const txs = [{ ...tx("chk", "2026-03-01T00:00:00Z"), invoiceId: "inv-1" }];
    expect(lastUsedAccount([payable, checking, cash], txs)?.id).toBe("chk");
  });
});
