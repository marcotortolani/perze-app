import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { AccountRow, TransactionRow } from "../db/schema";
import { buildAdjustmentPatch } from "@/features/movements/convert-to-adjustment";
import { accountsRepo } from "./accounts-repo";
import { GeneratedTransactionLockedError, INVOICE_OP, transactionsRepo } from "./transactions-repo";

const HH = "hh-1";

async function makeAccount(name: string): Promise<AccountRow> {
  return accountsRepo.create({
    householdId: HH, ownerId: "u", name, kind: "checking", institutionId: null, countryCode: "UY", currencyCode: "UYU", openingBalance: 0n, openingDate: "2026-12-01",
    creditLimit: null, statementDay: null, dueDay: null, interestRate: null, termMonths: null, includeInNetWorth: true, visibility: "household", color: null, icon: null, archivedAt: null, createdBy: "u",
  });
}

function tx(accountId: string, overrides: Partial<Parameters<typeof transactionsRepo.create>[0]> = {}): Parameters<typeof transactionsRepo.create>[0] {
  return {
    householdId: HH, createdBy: "u", kind: "income", occurredAt: "2026-12-02T12:00:00.000Z", accountId, counterAccountId: null, amount: 5_000n, currencyCode: "UYU",
    originalAmount: null, originalCurrency: null, originalRate: null, fxRate: null, fxSource: "identity", fxProvider: null, fxQuoteKind: null, fxResolvedAt: null, amountBase: 5_000n,
    counterAmount: null, counterCurrencyCode: null, counterFxRate: null, categoryId: null, payeeId: null, note: "Factura A-1", attachments: [], location: null, status: "cleared",
    visibility: "household", recurringId: null, installmentGroupId: null, installmentNumber: null, installmentTotal: null, source: "manual", ...overrides,
  };
}

describe("transactionsRepo — guarda de movimientos generados por una factura (C10)", () => {
  let account: AccountRow;
  let other: AccountRow;
  let leg: TransactionRow;
  let plain: TransactionRow;

  beforeEach(async () => {
    resetDbForTests(`perze-test-guard-${crypto.randomUUID()}`);
    account = await makeAccount("Cobro");
    other = await makeAccount("Otra");
    leg = await transactionsRepo.create(tx(account.id, { invoiceId: "inv-1", invoiceLeg: "own" }));
    plain = await transactionsRepo.create(tx(account.id));
  });
  afterEach(async () => {
    await getDb().delete();
  });

  it("rechaza cambiar monto, cuenta, fecha y tipo", async () => {
    for (const patch of [{ amount: 1n }, { accountId: other.id }, { occurredAt: "2026-12-05T12:00:00.000Z" }, { kind: "expense" as const }, { currencyCode: "USD" }, { invoiceId: null, invoiceLeg: null }]) {
      await expect(transactionsRepo.update(leg.id, patch)).rejects.toBeInstanceOf(GeneratedTransactionLockedError);
    }
    expect((await transactionsRepo.get(leg.id))?.amount).toBe(5_000n);
    expect((await accountsRepo.get(account.id))?.currentBalance).toBe(10_000n);
  });

  it("el error dice qué movimiento y de qué factura", async () => {
    const error = await transactionsRepo.update(leg.id, { amount: 1n }).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: "GeneratedTransactionLockedError", transactionId: leg.id, invoiceId: "inv-1" });
  });

  it("rechaza borrar (soft delete) y restaurar, sin tocar saldos ni el outbox", async () => {
    const outboxBefore = await getDb().outbox.count();
    await expect(transactionsRepo.softDelete(leg.id)).rejects.toBeInstanceOf(GeneratedTransactionLockedError);
    await expect(transactionsRepo.update(leg.id, { deletedAt: "2026-12-03T00:00:00.000Z" })).rejects.toBeInstanceOf(GeneratedTransactionLockedError);
    expect(await getDb().outbox.count()).toBe(outboxBefore);
    expect((await transactionsRepo.get(leg.id))?.deletedAt).toBeNull();
  });

  it("permite categoría, nota y tags (merge de categorías duplicadas, split)", async () => {
    const updated = await transactionsRepo.update(leg.id, { categoryId: "cat-x", note: "otra nota" });
    expect(updated).toMatchObject({ categoryId: "cat-x", note: "otra nota", clientRev: 2 });
  });

  it("un parche que repite los valores actuales no es un cambio", async () => {
    await expect(transactionsRepo.update(leg.id, { amount: leg.amount, accountId: leg.accountId, note: "x" })).resolves.toBeDefined();
  });

  it("convertir a ajuste cambia el tipo: se rechaza", async () => {
    await expect(transactionsRepo.update(leg.id, buildAdjustmentPatch(leg, "Ajuste"))).rejects.toBeInstanceOf(GeneratedTransactionLockedError);
  });

  it("con INVOICE_OP (solo invoicesRepo) pasa: cambiar y borrar", async () => {
    await transactionsRepo.update(leg.id, { amount: 7_000n }, { invoiceOp: INVOICE_OP });
    expect((await accountsRepo.get(account.id))?.currentBalance).toBe(12_000n);
    await transactionsRepo.softDelete(leg.id, { invoiceOp: INVOICE_OP });
    expect((await transactionsRepo.get(leg.id))?.deletedAt).not.toBeNull();
    await transactionsRepo.restore(leg.id, { invoiceOp: INVOICE_OP });
    expect((await transactionsRepo.get(leg.id))?.deletedAt).toBeNull();
  });

  it("un movimiento común no se ve afectado", async () => {
    await transactionsRepo.update(plain.id, { amount: 9_000n, accountId: other.id });
    await transactionsRepo.softDelete(plain.id);
    expect((await transactionsRepo.get(plain.id))?.deletedAt).not.toBeNull();
  });

  it("no rige para el sync: adoptServerRow y discardLocal siguen funcionando", async () => {
    await transactionsRepo.adoptServerRow({ ...leg, amount: 6_000n });
    await transactionsRepo.discardLocal(leg.id);
    expect(await transactionsRepo.get(leg.id)).toBeNull();
  });
});
