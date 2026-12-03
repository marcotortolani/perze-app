import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db/client";
import type { AccountRow, HouseholdRow } from "@/lib/db/schema";
import { accountsRepo } from "@/lib/repos/accounts-repo";
import { tagsRepo } from "@/lib/repos/tags-repo";
import { todayIso } from "@/lib/repos/ids";
import { invoicesRepo, type InvoiceInput, type InvoiceLabels } from "@/lib/repos/invoices-repo";
import { payLiabilityAccount } from "@/features/debts/pay-debt";
import { taxLiabilityId } from "@/features/invoices/liability-accounts";
import { liabilityCredit, liabilityOwed } from "@/features/invoices/pay-liability";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

// #073 — sobrepago → saldo a favor → próximo cobro: la transferencia del cobro netea el saldo a favor.
const HH = "hh-1";
const USER = "user-1";
const household = { id: HH, name: "Casa", baseCurrency: "UYU", enabledModules: ["invoicing"] } as unknown as HouseholdRow;
const labels: InvoiceLabels = { incomeCategoryName: "Facturación", taxLiabilityName: "IVA a pagar", partnerLiabilityName: (n) => `Parte de ${n}`, legNote: (n) => `Factura ${n}` };

async function makeAccount(openingBalance: bigint): Promise<AccountRow> {
  return accountsRepo.create({
    householdId: HH, ownerId: USER, name: "Cobro", kind: "checking", institutionId: null, countryCode: "UY", currencyCode: "UYU", openingBalance, openingDate: "2026-12-01",
    creditLimit: null, statementDay: null, dueDay: null, interestRate: null, termMonths: null, includeInNetWorth: true, visibility: "household", color: null, icon: null, archivedAt: null, createdBy: USER,
  });
}
const invoiceInput = (accountId: string, number: string, clientTagId: string): InvoiceInput => ({ number, clientTagId, issuedOn: "2026-12-01", accountId, netAmount: 100_000n, taxRateBps: 2200, taxOverride: null, partnerId: null, partnerShareBps: null, note: null });
const balance = async (id: string) => (await accountsRepo.get(id))!.currentBalance;

describe("sobrepago de un pasivo de Facturación", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-overpay-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await getDb().delete();
  });

  it("pagar de más deja saldo a favor y el próximo cobro lo netea", async () => {
    const account = await makeAccount(0n);
    const client = await tagsRepo.create(HH, "Cliente A");
    const taxId = taxLiabilityId(HH, "UYU");
    const collectParams = { household, userId: USER, collectedOn: todayIso(), labels };

    // Primer cobro: IVA 22.000 → el pasivo queda en -22.000.
    const first = await invoicesRepo.create(HH, USER, invoiceInput(account.id, "A-1", client.id));
    await invoicesRepo.collect(first.id, collectParams);
    const tax = (await accountsRepo.get(taxId))!;
    expect(tax.currentBalance).toBe(-22_000n);

    // Se paga 30.000 (8.000 de más): sale de la cuenta de cobro y el pasivo queda a favor.
    const source = (await accountsRepo.get(account.id))!;
    await payLiabilityAccount({ household, userId: USER, liabilityAccount: tax, source, amount: 30_000n, rate: null, note: "Pago de IVA", locale: "es", allowOverpay: true });
    const credited = (await accountsRepo.get(taxId))!;
    expect(credited.currentBalance).toBe(8_000n);
    expect([liabilityOwed(credited), liabilityCredit(credited)]).toEqual([0n, 8_000n]);

    // Segundo cobro: IVA 22.000 → el saldo a favor se descuenta, queda debiendo 14.000.
    const second = await invoicesRepo.create(HH, USER, invoiceInput(account.id, "A-2", client.id));
    await invoicesRepo.collect(second.id, collectParams);
    const netted = (await accountsRepo.get(taxId))!;
    expect(netted.currentBalance).toBe(-14_000n);
    expect([liabilityOwed(netted), liabilityCredit(netted)]).toEqual([14_000n, 0n]);
    expect(await balance(account.id)).toBeGreaterThan(0n);
  });
});
