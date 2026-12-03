import { describe, expect, it } from "vitest";
import { destinationPickerAccounts, resolveTransferDefaults, sourcePickerAccounts, resolveTransferOrigin, suggestTransferDestination, type TransferHistoryItem } from "./transfer-suggestion";
import type { AccountRow } from "@/lib/db/schema";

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

function transfer(from: string, to: string | null, createdAt: string, extra: Partial<TransferHistoryItem> = {}): TransferHistoryItem {
  return { kind: "transfer", accountId: from, counterAccountId: to, createdAt, deletedAt: null, ...extra };
}

const accounts = [account("a", 0), account("b", 1), account("c", 2)];

describe("suggestTransferDestination", () => {
  it("sin historial devuelve undefined", () => {
    expect(suggestTransferDestination(accounts, [], "a")).toBeUndefined();
  });

  it("ignora movimientos que no son transferencias", () => {
    const history: TransferHistoryItem[] = [{ kind: "expense", accountId: "a", counterAccountId: "b", createdAt: "2026-02-01T00:00:00.000Z", deletedAt: null }];
    expect(suggestTransferDestination(accounts, history, "a")).toBeUndefined();
  });

  it("gana el par más frecuente desde ese origen", () => {
    const history = [
      transfer("a", "b", "2026-02-01T00:00:00.000Z"),
      transfer("a", "c", "2026-02-02T00:00:00.000Z"),
      transfer("a", "c", "2026-02-03T00:00:00.000Z"),
      transfer("a", "b", "2026-02-04T00:00:00.000Z"),
      transfer("a", "c", "2026-02-05T00:00:00.000Z"),
    ];
    expect(suggestTransferDestination(accounts, history, "a")?.id).toBe("c");
  });

  it("en empate gana el par más reciente", () => {
    const history = [transfer("a", "b", "2026-02-01T00:00:00.000Z"), transfer("a", "c", "2026-02-02T00:00:00.000Z")];
    expect(suggestTransferDestination(accounts, history, "a")?.id).toBe("c");
  });

  it("sin pares desde ese origen cae a la última transferencia", () => {
    const history = [transfer("b", "c", "2026-02-01T00:00:00.000Z"), transfer("c", "b", "2026-02-02T00:00:00.000Z")];
    expect(suggestTransferDestination(accounts, history, "a")?.id).toBe("b");
  });

  it("excluye destino = origen", () => {
    // La última transferencia fue hacia "a": no puede sugerirse con origen "a".
    const history = [transfer("b", "c", "2026-02-01T00:00:00.000Z"), transfer("b", "a", "2026-02-02T00:00:00.000Z")];
    expect(suggestTransferDestination(accounts, history, "a")?.id).toBe("c");
  });

  it("excluye cuentas archivadas", () => {
    const withArchived = [account("a", 0), account("b", 1, { archivedAt: "2026-03-01T00:00:00.000Z" }), account("c", 2)];
    const history = [transfer("a", "b", "2026-02-02T00:00:00.000Z"), transfer("a", "b", "2026-02-03T00:00:00.000Z"), transfer("a", "c", "2026-02-01T00:00:00.000Z")];
    expect(suggestTransferDestination(withArchived, history, "a")?.id).toBe("c");
  });

  it("ignora transferencias borradas", () => {
    const history = [transfer("a", "b", "2026-02-01T00:00:00.000Z", { deletedAt: "2026-02-02T00:00:00.000Z" })];
    expect(suggestTransferDestination(accounts, history, "a")).toBeUndefined();
  });
});

describe("resolveTransferOrigin", () => {
  const history = [transfer("b", "c", "2026-02-01T00:00:00.000Z", { createdAt: "2026-02-01T00:00:00.000Z" })];

  it("flujo normal: origen = última cuenta usada", () => {
    expect(resolveTransferOrigin(accounts, history, null, false)?.id).toBe("b");
  });

  it("sin historial cae a la primera cuenta activa por sortOrder", () => {
    expect(resolveTransferOrigin(accounts, [], null, false)?.id).toBe("a");
  });

  it("no propone como origen la cuenta que ya es el destino", () => {
    expect(resolveTransferOrigin(accounts, history, "b", false)?.id).not.toBe("b");
  });

  it("flujo precargado ('pagar tarjeta'): el origen no se prellena", () => {
    expect(resolveTransferOrigin(accounts, history, "c", true)).toBeUndefined();
  });
});

describe("resolveTransferDefaults", () => {
  const history = [transfer("a", "b", "2026-02-01T00:00:00.000Z"), transfer("a", "b", "2026-02-02T00:00:00.000Z")];
  const base = { accounts, transactions: history, suggestedCounterId: null, preloaded: false };

  it("sin origen y precargado: no prellena nada", () => {
    expect(resolveTransferDefaults({ ...base, accountId: null, counterAccountId: "c", preloaded: true })).toBeNull();
  });

  it("sin origen y flujo normal: prellena el origen", () => {
    expect(resolveTransferDefaults({ ...base, accountId: null, counterAccountId: null })).toEqual({ accountId: "a" });
  });

  it("con origen y destino vacío: sugiere el destino", () => {
    expect(resolveTransferDefaults({ ...base, accountId: "a", counterAccountId: null })).toEqual({ counterAccountId: "b" });
  });

  it("destino elegido a mano no se pisa al cambiar el origen", () => {
    expect(resolveTransferDefaults({ ...base, accountId: "a", counterAccountId: "c", suggestedCounterId: "b" })).toBeNull();
  });

  it("destino que era el sugerido se recalcula al cambiar el origen", () => {
    const h = [transfer("c", "a", "2026-02-03T00:00:00.000Z")];
    expect(resolveTransferDefaults({ ...base, transactions: h, accountId: "c", counterAccountId: "b", suggestedCounterId: "b" })).toEqual({ counterAccountId: "a" });
  });

  it("precargado sin destino en el prefill: no sugiere destino aunque haya origen", () => {
    expect(resolveTransferDefaults({ ...base, accountId: "a", counterAccountId: null, preloaded: true })).toBeNull();
  });
});

describe("sourcePickerAccounts", () => {
  it("en transferencia excluye el destino", () => {
    expect(sourcePickerAccounts(accounts, "transfer", "b").map((a) => a.id)).toEqual(["a", "c"]);
  });

  it("en gasto/ingreso no excluye nada, aunque quede un destino viejo", () => {
    expect(sourcePickerAccounts(accounts, "expense", "b")).toHaveLength(3);
    expect(sourcePickerAccounts(accounts, "income", "b")).toHaveLength(3);
  });
});

describe("cuentas payable (C02)", () => {
  const origin = account("origin", 0);
  const payable = account("pay", 1, { kind: "payable" });
  const dest = account("dest", 2);

  it("suggestTransferDestination no sugiere una payable aunque sea el par más frecuente", () => {
    const txs = [transfer("origin", "pay", "2026-03-01T00:00:00Z"), transfer("origin", "pay", "2026-03-02T00:00:00Z"), transfer("origin", "dest", "2026-03-03T00:00:00Z")];
    expect(suggestTransferDestination([origin, payable, dest], txs, "origin")?.id).toBe("dest");
  });

  it("suggestTransferDestination devuelve undefined si el único destino histórico es payable", () => {
    expect(suggestTransferDestination([origin, payable], [transfer("origin", "pay", "2026-03-01T00:00:00Z")], "origin")).toBeUndefined();
  });

  it("resolveTransferOrigin no propone una payable ni una pata de factura", () => {
    const txs = [{ accountId: "origin", createdAt: "2026-01-01T00:00:00Z" }, { accountId: "pay", createdAt: "2026-03-01T00:00:00Z" }, { accountId: "dest", createdAt: "2026-04-01T00:00:00Z", invoiceId: "inv-1" }];
    expect(resolveTransferOrigin([origin, payable, dest], txs, null, false)?.id).toBe("origin");
  });

  it("destinationPickerAccounts saca el origen y las payable", () => {
    expect(destinationPickerAccounts([origin, payable, dest], "origin").map((a) => a.id)).toEqual(["dest"]);
  });

  it("sourcePickerAccounts saca las payable en gasto, ingreso y transferencia", () => {
    for (const kind of ["expense", "income", "transfer"] as const) {
      expect(sourcePickerAccounts([origin, payable, dest], kind, null).map((a) => a.id)).toEqual(["origin", "dest"]);
    }
  });
});
