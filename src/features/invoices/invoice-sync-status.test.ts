import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db/client";
import type { HouseholdRow } from "@/lib/db/schema";
import { accountsRepo } from "@/lib/repos/accounts-repo";
import { invoicesRepo, type InvoiceLabels } from "@/lib/repos/invoices-repo";
import { tagsRepo } from "@/lib/repos/tags-repo";
import { todayIso } from "@/lib/repos/ids";
import { invoiceSyncStates, invoiceSyncStatus, summarizeInvoiceSync } from "./invoice-sync-status";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

const HH = "hh-1";
const household = { id: HH, name: "Casa", baseCurrency: "UYU", enabledModules: ["invoicing"] } as unknown as HouseholdRow;
const labels: InvoiceLabels = { incomeCategoryName: "Facturación", taxLiabilityName: "Impuesto a pagar", partnerLiabilityName: (n) => n, legNote: (n) => `Factura ${n}` };

describe("invoiceSyncStatus — C06", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-invsync-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await getDb().delete();
  });

  it("summarizeInvoiceSync: failed/dead/conflict piden atención; pending/syncing, en camino; vacío, sincronizado", () => {
    expect(summarizeInvoiceSync([])).toMatchObject({ state: "synced" });
    expect(summarizeInvoiceSync([{ status: "pending" }, { status: "syncing" }])).toMatchObject({ state: "syncing", pendingCount: 2 });
    expect(summarizeInvoiceSync([{ status: "pending" }, { status: "failed" }])).toMatchObject({ state: "attention", failedCount: 1 });
    expect(summarizeInvoiceSync([{ status: "dead" }])).toMatchObject({ state: "attention", failedCount: 1 });
    expect(summarizeInvoiceSync([{ status: "conflict" }])).toMatchObject({ state: "attention", conflictCount: 1 });
  });

  it("junta la factura, sus patas y los pasivos payable; ignora lo ajeno", async () => {
    const account = await accountsRepo.create({
      householdId: HH, ownerId: "u", name: "Cobro", kind: "checking", institutionId: null, countryCode: "UY", currencyCode: "UYU", openingBalance: 0n, openingDate: "2026-12-01",
      creditLimit: null, statementDay: null, dueDay: null, interestRate: null, termMonths: null, includeInNetWorth: true, visibility: "household", color: null, icon: null, archivedAt: null, createdBy: "u",
    });
    const tag = await tagsRepo.create(HH, "Cliente");
    const inv = await invoicesRepo.create(HH, "u", { number: "A-1", clientTagId: tag.id, issuedOn: "2026-12-01", accountId: account.id, netAmount: 100_000n, taxRateBps: 2200, taxOverride: null, partnerId: null, partnerShareBps: null, note: null });
    const unrelated = await invoicesRepo.create(HH, "u", { number: "B-1", clientTagId: tag.id, issuedOn: "2026-12-01", accountId: account.id, netAmount: 5n, taxRateBps: 0, taxOverride: null, partnerId: null, partnerShareBps: null, note: null });
    await getDb().outbox.clear();
    await invoicesRepo.collect(inv.id, { household, userId: "u", collectedOn: todayIso(), labels });

    // factura (update) + 2 patas (own, tax) + 1 cuenta payable (impuesto) = 4. La cuenta de cobro, el tag y la otra factura no cuentan.
    const status = await invoiceSyncStatus(inv.id);
    expect(status).toMatchObject({ state: "syncing", pendingCount: 4, failedCount: 0 });
    expect((await invoiceSyncStatus(unrelated.id)).pendingCount).toBe(0);

    // Una de las entradas falla (la cuenta payable) → atención.
    const payableEntry = (await getDb().outbox.toArray()).find((e) => e.table === "accounts")!;
    await getDb().outbox.update(payableEntry.id!, { status: "failed" });
    expect(await invoiceSyncStatus(inv.id)).toMatchObject({ state: "attention", failedCount: 1, pendingCount: 3 });
  });

  it("invoiceSyncStates: una pasada por todas las facturas con algo en el outbox", async () => {
    const account = await accountsRepo.create({
      householdId: HH, ownerId: "u", name: "Cobro", kind: "checking", institutionId: null, countryCode: "UY", currencyCode: "UYU", openingBalance: 0n, openingDate: "2026-12-01",
      creditLimit: null, statementDay: null, dueDay: null, interestRate: null, termMonths: null, includeInNetWorth: true, visibility: "household", color: null, icon: null, archivedAt: null, createdBy: "u",
    });
    const tag = await tagsRepo.create(HH, "Cliente");
    const mk = (number: string) => invoicesRepo.create(HH, "u", { number, clientTagId: tag.id, issuedOn: "2026-12-01", accountId: account.id, netAmount: 1000n, taxRateBps: 0, taxOverride: null, partnerId: null, partnerShareBps: null, note: null });
    const a = await mk("A");
    const b = await mk("B");
    const c = await mk("C");
    await getDb().outbox.clear();
    await invoicesRepo.collect(a.id, { household, userId: "u", collectedOn: todayIso(), labels });
    await invoicesRepo.update(b.id, { number: "B2", clientTagId: tag.id, issuedOn: "2026-12-01", accountId: account.id, netAmount: 1000n, taxRateBps: 0, taxOverride: null, partnerId: null, partnerShareBps: null, note: null }, labels);
    const failed = (await getDb().outbox.toArray()).find((e) => e.table === "invoices" && e.entityId === b.id)!;
    await getDb().outbox.update(failed.id!, { status: "failed" });

    const states = await invoiceSyncStates();
    expect(states[a.id]).toBe("syncing");
    expect(states[b.id]).toBe("attention");
    expect(states[c.id]).toBeUndefined();
  });
});
