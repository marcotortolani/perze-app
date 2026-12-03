import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { AccountRow } from "../db/schema";
import { PayableAccountProtectedError, accountsRepo } from "./accounts-repo";
import { transactionsRepo } from "./transactions-repo";

const base: Parameters<typeof accountsRepo.create>[0] = {
  householdId: "hh-1", ownerId: "u", name: "Impuesto a pagar", kind: "payable", institutionId: null, countryCode: "UY", currencyCode: "UYU", openingBalance: 0n, openingDate: "2026-12-01",
  creditLimit: null, statementDay: null, dueDay: null, interestRate: null, termMonths: null, includeInNetWorth: true, visibility: "household", color: null, icon: null, archivedAt: null, createdBy: "u",
};

describe("accountsRepo — pasivos de Facturación (C07)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-payable-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await getDb().delete();
  });

  it("create con id opcional (v5 para los pasivos); sin id sigue generando uno", async () => {
    expect((await accountsRepo.create({ ...base, id: "fixed-id" })).id).toBe("fixed-id");
    expect((await accountsRepo.create({ ...base, kind: "checking" })).id).toHaveLength(36);
  });

  it("una cuenta payable no se borra", async () => {
    const a = await accountsRepo.create(base);
    const before = await getDb().outbox.count();
    await expect(accountsRepo.softDelete(a.id)).rejects.toBeInstanceOf(PayableAccountProtectedError);
    expect((await accountsRepo.get(a.id))?.deletedAt).toBeNull();
    expect(await getDb().outbox.count()).toBe(before);
  });

  it("se archiva solo con saldo 0", async () => {
    const a = await accountsRepo.create(base);
    const b = await accountsRepo.create({ ...base, kind: "checking", name: "Banco" });
    await transactionsRepo.create({
      householdId: "hh-1", createdBy: "u", kind: "transfer", occurredAt: "2026-12-02T12:00:00.000Z", accountId: a.id, counterAccountId: b.id, amount: 100n, currencyCode: "UYU",
      originalAmount: null, originalCurrency: null, originalRate: null, fxRate: null, fxSource: "identity", fxProvider: null, fxQuoteKind: null, fxResolvedAt: null, amountBase: null,
      counterAmount: 100n, counterCurrencyCode: "UYU", counterFxRate: null, categoryId: null, payeeId: null, note: null, attachments: [], location: null, status: "cleared",
      visibility: "household", recurringId: null, installmentGroupId: null, installmentNumber: null, installmentTotal: null, source: "manual",
    });
    await expect(accountsRepo.archive(a.id)).rejects.toMatchObject({ reason: "archive_with_balance" });
    await expect(accountsRepo.update(a.id, { archivedAt: "2026-12-03T00:00:00.000Z" })).rejects.toBeInstanceOf(PayableAccountProtectedError);
    // Las demás cuentas no tienen esta restricción.
    await accountsRepo.archive(b.id);
    await accountsRepo.softDelete(b.id);
  });

  it("restore revierte un soft delete (y encola)", async () => {
    const a = await accountsRepo.create({ ...base, kind: "checking" });
    await accountsRepo.softDelete(a.id);
    await getDb().outbox.clear();
    await accountsRepo.restore(a.id);
    const restored: AccountRow | null = await accountsRepo.get(a.id);
    expect(restored?.deletedAt).toBeNull();
    expect((await getDb().outbox.toArray()).map((e) => e.op)).toEqual(["update"]);
  });

  it("restaurar una payable soft-borrada por otro camino sí se permite", async () => {
    const a = await accountsRepo.create(base);
    await getDb().accounts.update(a.id, { deletedAt: "2026-12-01T00:00:00.000Z" });
    await accountsRepo.restore(a.id);
    expect((await accountsRepo.get(a.id))?.deletedAt).toBeNull();
  });
});
