import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { HouseholdRow } from "../db/schema";
import { accountsRepo } from "./accounts-repo";
import { tagsRepo } from "./tags-repo";
import { todayIso } from "./ids";
import { invoicePartnersRepo, InvoicePartnerError } from "./invoice-partners-repo";
import { invoicesRepo, type InvoiceLabels } from "./invoices-repo";
import { transactionsRepo } from "./transactions-repo";
import { partnerLiabilityId } from "@/features/invoices/liability-accounts";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

const HH = "hh-1";
const USER = "user-1";
const household = { id: HH, name: "Casa", baseCurrency: "UYU", enabledModules: ["invoicing"] } as unknown as HouseholdRow;
const labels: InvoiceLabels = { incomeCategoryName: "Facturación", taxLiabilityName: "Impuesto a pagar", partnerLiabilityName: (n) => `Parte de ${n}`, legNote: (n) => `Factura ${n}` };

describe("invoicePartnersRepo", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-partners-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await getDb().delete();
  });

  async function collectedWithPartner() {
    const account = await accountsRepo.create({
      householdId: HH, ownerId: USER, name: "Cobro", kind: "checking", institutionId: null, countryCode: "UY", currencyCode: "UYU", openingBalance: 0n, openingDate: "2026-12-01",
      creditLimit: null, statementDay: null, dueDay: null, interestRate: null, termMonths: null, includeInNetWorth: true, visibility: "household", color: null, icon: null, archivedAt: null, createdBy: USER,
    });
    const tag = await tagsRepo.create(HH, "Cliente");
    const partner = await invoicePartnersRepo.create({ householdId: HH, name: "Socio", createdBy: USER });
    const invoice = await invoicesRepo.create(HH, USER, {
      number: "A-1", clientTagId: tag.id, issuedOn: "2026-12-01", accountId: account.id, netAmount: 100_000n, taxRateBps: 0, taxOverride: null, partnerId: partner.id, partnerShareBps: 5000, note: null,
    });
    await invoicesRepo.collect(invoice.id, { household, userId: USER, collectedOn: todayIso(), labels });
    return { account, partner, liabilityId: partnerLiabilityId(partner.id, "UYU") };
  }

  it("CRUD: crea (50 % por defecto), edita, lista sin archivados; no hay borrado", async () => {
    const p = await invoicePartnersRepo.create({ householdId: HH, name: "  Ana ", createdBy: USER });
    expect(p.name).toBe("Ana");
    expect(p.defaultShareBps).toBe(5000);
    expect(p.clientRev).toBe(1);
    const edited = await invoicePartnersRepo.update(p.id, { name: "Ana M.", defaultShareBps: 3000 });
    expect(edited.clientRev).toBe(2);
    expect((await invoicePartnersRepo.get(p.id))?.defaultShareBps).toBe(3000);
    expect(await invoicePartnersRepo.list(HH)).toHaveLength(1);
    expect("delete" in invoicePartnersRepo || "softDelete" in invoicePartnersRepo).toBe(false);

    const outbox = await getDb().outbox.toArray();
    expect(outbox.map((e) => `${e.table}:${e.op}`)).toEqual(["invoice_partners:insert", "invoice_partners:update"]);
  });

  it("valida nombre y porcentaje", async () => {
    await expect(invoicePartnersRepo.create({ householdId: HH, name: "  ", createdBy: USER })).rejects.toMatchObject({ code: "invalidName" });
    await expect(invoicePartnersRepo.create({ householdId: HH, name: "X", defaultShareBps: 0, createdBy: USER })).rejects.toMatchObject({ code: "invalidShare" });
    await expect(invoicePartnersRepo.create({ householdId: HH, name: "X", defaultShareBps: 10_001, createdBy: USER })).rejects.toMatchObject({ code: "invalidShare" });
  });

  it("archivar con facturas emitidas sin cobrar → bloqueado; anulada o cobrada ya no bloquea", async () => {
    const account = await accountsRepo.create({
      householdId: HH, ownerId: USER, name: "Cobro", kind: "checking", institutionId: null, countryCode: "UY", currencyCode: "UYU", openingBalance: 0n, openingDate: "2026-12-01",
      creditLimit: null, statementDay: null, dueDay: null, interestRate: null, termMonths: null, includeInNetWorth: true, visibility: "household", color: null, icon: null, archivedAt: null, createdBy: USER,
    });
    const tag = await tagsRepo.create(HH, "Cliente");
    const partner = await invoicePartnersRepo.create({ householdId: HH, name: "Socio", createdBy: USER });
    const invoice = await invoicesRepo.create(HH, USER, {
      number: "A-1", clientTagId: tag.id, issuedOn: "2026-12-01", accountId: account.id, netAmount: 100_000n, taxRateBps: 0, taxOverride: null, partnerId: partner.id, partnerShareBps: 5000, note: null,
    });
    const before = await getDb().outbox.count();
    await expect(invoicePartnersRepo.archive(partner.id)).rejects.toMatchObject({ code: "partnerHasPendingInvoices", partnerName: "Socio" });
    expect(await getDb().outbox.count()).toBe(before);
    await invoicesRepo.markVoid(invoice.id);
    await invoicePartnersRepo.archive(partner.id);
    expect((await invoicePartnersRepo.get(partner.id))?.archivedAt).not.toBeNull();
  });

  it("archivar con saldo distinto de 0 → bloqueado, sin escribir nada", async () => {
    const { partner, liabilityId } = await collectedWithPartner();
    expect((await accountsRepo.get(liabilityId))?.currentBalance).toBe(-50_000n);
    const before = await getDb().outbox.count();
    const error = await invoicePartnersRepo.archive(partner.id).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvoicePartnerError);
    expect(error).toMatchObject({ code: "partnerBalanceNotZero", partnerName: "Socio" });
    expect(await getDb().outbox.count()).toBe(before);
    expect((await invoicePartnersRepo.get(partner.id))?.archivedAt).toBeNull();
    expect((await accountsRepo.get(liabilityId))?.archivedAt).toBeNull();
  });

  it("archivar con saldo 0 → archiva al socio junto con sus pasivos; no aparece en el selector", async () => {
    const { account, partner, liabilityId } = await collectedWithPartner();
    // Se le paga lo pendiente: transferencia cuenta → pasivo por el saldo.
    await transactionsRepo.create({
      householdId: HH, createdBy: USER, kind: "transfer", occurredAt: new Date().toISOString(), accountId: account.id, counterAccountId: liabilityId, amount: 50_000n, currencyCode: "UYU",
      originalAmount: null, originalCurrency: null, originalRate: null, fxRate: null, fxSource: "identity", fxProvider: null, fxQuoteKind: null, fxResolvedAt: null, amountBase: null,
      counterAmount: 50_000n, counterCurrencyCode: "UYU", counterFxRate: null, categoryId: null, payeeId: null, note: null, attachments: [], location: null, status: "cleared",
      visibility: "household", recurringId: null, installmentGroupId: null, installmentNumber: null, installmentTotal: null, source: "manual",
    });
    expect((await accountsRepo.get(liabilityId))?.currentBalance).toBe(0n);

    await invoicePartnersRepo.archive(partner.id);
    expect((await invoicePartnersRepo.get(partner.id))?.archivedAt).not.toBeNull();
    expect((await accountsRepo.get(liabilityId))?.archivedAt).not.toBeNull();
    expect(await invoicePartnersRepo.list(HH)).toHaveLength(0);
    expect(await invoicePartnersRepo.list(HH, { includeArchived: true })).toHaveLength(1);

    await invoicePartnersRepo.unarchive(partner.id);
    expect(await invoicePartnersRepo.list(HH)).toHaveLength(1);
  });
});
