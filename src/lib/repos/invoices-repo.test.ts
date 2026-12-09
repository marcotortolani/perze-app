import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { AccountRow, HouseholdRow, TransactionRow } from "../db/schema";
import { classifyCashFlow } from "../analytics/cash-flow";
import { accountsRepo } from "./accounts-repo";
import { tagsRepo } from "./tags-repo";
import { todayIso } from "./ids";
import { invoicePartnersRepo } from "./invoice-partners-repo";
import { outbox } from "../offline/outbox";
import { InvoiceError, UndoCollectNotAllowedError, canUndoCollect, invoicesRepo, type InvoiceInput, type InvoiceLabels } from "./invoices-repo";
import { GeneratedTransactionLockedError, transactionsRepo } from "./transactions-repo";
import { partnerLiabilityId, taxLiabilityId } from "@/features/invoices/liability-accounts";
import { planCollection, toCollectableInvoice } from "@/features/invoices/collection";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

const HH = "hh-1";
const USER = "user-1";
const OTHER = "user-2";

const household = { id: HH, name: "Casa", baseCurrency: "UYU", enabledModules: ["invoicing"] } as unknown as HouseholdRow;

const labels: InvoiceLabels = {
  incomeCategoryName: "Facturación",
  taxLiabilityName: "Impuesto a pagar",
  partnerLiabilityName: (n) => `Parte de ${n}`,
  legNote: (n) => `Factura ${n}`,
};

async function makeAccount(overrides: Partial<Parameters<typeof accountsRepo.create>[0]> = {}): Promise<AccountRow> {
  return accountsRepo.create({
    householdId: HH,
    ownerId: USER,
    name: "Cobro",
    kind: "checking",
    institutionId: null,
    countryCode: "UY",
    currencyCode: "UYU",
    openingBalance: 0n,
    openingDate: "2026-12-01",
    creditLimit: null,
    statementDay: null,
    dueDay: null,
    interestRate: null,
    termMonths: null,
    includeInNetWorth: true,
    visibility: "household",
    color: null,
    icon: null,
    archivedAt: null,
    createdBy: USER,
    ...overrides,
  });
}

function input(accountId: string, overrides: Partial<InvoiceInput> = {}): InvoiceInput {
  return {
    number: "A-1",
    clientTagId: null,
    issuedOn: "2026-12-01",
    accountId,
    netAmount: 100_000n,
    taxRateBps: 2200,
    taxOverride: null,
    partnerId: null,
    partnerShareBps: null,
    note: null,
    ...overrides,
  };
}

async function outboxCount(): Promise<number> {
  return getDb().outbox.count();
}

async function balance(id: string): Promise<bigint> {
  return (await accountsRepo.get(id))!.currentBalance;
}

describe("invoicesRepo", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-invoices-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await getDb().delete();
  });

  async function issued(extra: Partial<InvoiceInput> = {}) {
    const account = await makeAccount();
    const tag = await tagsRepo.create(HH, "Cliente A");
    const partner = await invoicePartnersRepo.create({ householdId: HH, name: "Socio", createdBy: USER });
    const invoice = await invoicesRepo.create(HH, USER, input(account.id, { clientTagId: tag.id, partnerId: partner.id, partnerShareBps: 5000, ...extra }));
    return { account, tag, partner, invoice };
  }

  const collectParams = { household, userId: USER, collectedOn: todayIso(), labels };

  describe("alta y estados", () => {
    it("completa queda emitida y con montos exactos; el impuesto corregido se guarda", async () => {
      const { invoice } = await issued({ taxOverride: 22_001n });
      expect(invoice.status).toBe("issued");
      expect(invoice.taxAmount).toBe(22_001n);
      expect(invoice.taxOverridden).toBe(true);
      expect(invoice.totalAmount).toBe(122_001n);
      expect(invoice.partnerAmount).toBe(50_000n);
      expect(invoice.currencyCode).toBe("UYU");
    });

    it("incompleta queda borrador; sin número, cliente ni neto no se guarda", async () => {
      const account = await makeAccount();
      const draft = await invoicesRepo.create(HH, USER, input(account.id, { number: null, netAmount: 5n, taxRateBps: null, issuedOn: null }));
      expect(draft.status).toBe("draft");
      await expect(invoicesRepo.create(HH, USER, input(account.id, { number: null, netAmount: null }))).rejects.toMatchObject({ code: "draftEmpty" });
    });

    it("un borrador puede tener socio y no tener neto", async () => {
      const partner = await invoicePartnersRepo.create({ householdId: HH, name: "Socio", createdBy: USER });
      const draft = await invoicesRepo.create(HH, USER, {
        number: "B-1", clientTagId: null, issuedOn: null, accountId: null, netAmount: null, taxRateBps: null, taxOverride: null, partnerId: partner.id, partnerShareBps: 5000, note: null,
      });
      expect(draft.status).toBe("draft");
      expect(draft.partnerAmount).toBeNull();
    });

    it("cuenta de cobro: privada, pasivo o inexistente se rechazan (mismo criterio que la base)", async () => {
      const priv = await makeAccount({ visibility: "private" });
      await expect(invoicesRepo.create(HH, USER, input(priv.id))).rejects.toMatchObject({ code: "accountNotShared" });
      const payable = await makeAccount({ kind: "payable" });
      await expect(invoicesRepo.create(HH, USER, input(payable.id))).rejects.toMatchObject({ code: "accountNotSpendable" });
      await expect(invoicesRepo.create(HH, USER, input("nope"))).rejects.toMatchObject({ code: "accountNotFound" });
    });

    it("la moneda de la factura es la de la cuenta", async () => {
      const usd = await makeAccount({ currencyCode: "USD" });
      expect((await invoicesRepo.create(HH, USER, input(usd.id))).currencyCode).toBe("USD");
    });

    it("la moneda elegida tiene que ser la de la cuenta; sin cuenta se guarda tal cual", async () => {
      const usd = await makeAccount({ currencyCode: "USD" });
      await expect(invoicesRepo.create(HH, USER, input(usd.id, { currencyCode: "UYU" }))).rejects.toMatchObject({ code: "currencyMismatch" });
      expect((await invoicesRepo.create(HH, USER, input(usd.id, { currencyCode: "USD" }))).currencyCode).toBe("USD");
      expect((await invoicesRepo.create(HH, USER, input(usd.id, { accountId: null, currencyCode: "EUR" }))).currencyCode).toBe("EUR");
    });

    it("editar un borrador sin cuenta ni moneda en el input conserva su moneda", async () => {
      const draft = await invoicesRepo.create(HH, USER, { number: "B-2", clientTagId: null, issuedOn: null, accountId: null, currencyCode: "EUR", netAmount: null, taxRateBps: null, taxOverride: null, partnerId: null, partnerShareBps: null, note: null });
      const edited = await invoicesRepo.update(draft.id, { number: "B-3", clientTagId: null, issuedOn: null, accountId: null, netAmount: null, taxRateBps: null, taxOverride: null, partnerId: null, partnerShareBps: null, note: null }, labels);
      expect(edited.currencyCode).toBe("EUR");
    });

    it("socio y porcentaje van juntos", async () => {
      const account = await makeAccount();
      await expect(invoicesRepo.create(HH, USER, input(account.id, { partnerId: "p", partnerShareBps: null }))).rejects.toMatchObject({ code: "invalidPartnerShare" });
    });

    it("editar una emitida rederiva el estado; borrar y restaurar; anular y deshacer la anulación", async () => {
      const { invoice } = await issued();
      const edited = await invoicesRepo.update(invoice.id, input(invoice.accountId!, { number: null, clientTagId: invoice.clientTagId, partnerId: invoice.partnerId, partnerShareBps: 5000 }), labels);
      expect(edited.status).toBe("draft");
      const re = await invoicesRepo.update(invoice.id, input(invoice.accountId!, { clientTagId: invoice.clientTagId }), labels);
      expect(re.status).toBe("issued");

      expect((await invoicesRepo.markVoid(invoice.id)).status).toBe("void");
      await expect(invoicesRepo.update(invoice.id, input(invoice.accountId!), labels)).rejects.toMatchObject({ code: "invalidStatus" });
      expect((await invoicesRepo.unvoid(invoice.id)).status).toBe("issued");

      await invoicesRepo.markVoid(invoice.id);
      await invoicesRepo.softDelete(invoice.id);
      expect(await invoicesRepo.list(HH)).toHaveLength(0);
      await invoicesRepo.restore(invoice.id);
      expect(await invoicesRepo.list(HH)).toHaveLength(1);
    });

    it("una emitida o una cobrada no se eliminan: primero se anulan o se deshace el cobro", async () => {
      const { invoice } = await issued();
      await expect(invoicesRepo.softDelete(invoice.id)).rejects.toMatchObject({ code: "invalidStatus" });
      await invoicesRepo.collect(invoice.id, collectParams);
      await expect(invoicesRepo.softDelete(invoice.id)).rejects.toMatchObject({ code: "invalidStatus" });
      expect(await invoicesRepo.list(HH)).toHaveLength(1);
    });

    it("una anulada se elimina y se restaura con deshacer; desaparece de la lista", async () => {
      const { invoice } = await issued();
      await invoicesRepo.markVoid(invoice.id);
      await invoicesRepo.softDelete(invoice.id);
      expect(await invoicesRepo.list(HH)).toHaveLength(0);
      await invoicesRepo.restore(invoice.id);
      const [restored] = await invoicesRepo.list(HH);
      expect(restored?.status).toBe("void");
    });

    it("una que pasó por cobrar → deshacer cobro → anular se elimina sin patas vivas", async () => {
      const { invoice } = await issued();
      await invoicesRepo.collect(invoice.id, collectParams);
      await invoicesRepo.undoCollect(invoice.id, { userId: USER, role: "member" });
      await invoicesRepo.markVoid(invoice.id);
      await invoicesRepo.softDelete(invoice.id);
      expect(await invoicesRepo.list(HH)).toHaveLength(0);
      const live = (await getDb().transactions.toArray()).filter((tx) => tx.invoiceId === invoice.id && tx.deletedAt === null);
      expect(live).toHaveLength(0);
    });

    it("hasInvoicesForAccount: pasar a privada una cuenta con facturas se bloquea desde #069", async () => {
      const { account, invoice } = await issued();
      expect(await invoicesRepo.hasInvoicesForAccount(account.id)).toBe(true);
      await invoicesRepo.markVoid(invoice.id);
      await invoicesRepo.softDelete(invoice.id);
      expect(await invoicesRepo.hasInvoicesForAccount(account.id)).toBe(false);
    });
  });

  describe("cobro", () => {
    it("genera las tres patas en una transacción: la cuenta sube el total y el ingreso es solo la parte propia", async () => {
      const { account, tag, partner, invoice } = await issued();
      const { invoice: collected, legs } = await invoicesRepo.collect(invoice.id, collectParams);

      expect(collected.status).toBe("collected");
      expect(collected.collectedAt).not.toBeNull();
      expect(legs.map((l) => l.invoiceLeg).sort()).toEqual(["own", "partner", "tax"]);
      expect(legs.every((l) => l.invoiceId === invoice.id && l.visibility === "household" && l.note === "Factura A-1")).toBe(true);

      // total = 100.000 + 22.000
      expect(await balance(account.id)).toBe(122_000n);
      expect(await balance(taxLiabilityId(HH, "UYU"))).toBe(-22_000n);
      expect(await balance(partnerLiabilityId(partner.id, "UYU"))).toBe(-50_000n);

      const own = legs.find((l) => l.invoiceLeg === "own")!;
      expect(own.kind).toBe("income");
      expect(own.amount).toBe(50_000n);
      expect(classifyCashFlow(own)).toEqual({ bucket: "inflow", magnitude: 50_000n });
      for (const leg of legs.filter((l) => l.invoiceLeg !== "own")) {
        expect(leg.kind).toBe("transfer");
        expect(leg.counterAccountId).toBe(account.id);
        expect(classifyCashFlow(leg).bucket).toBe("structural");
      }

      // categoría "Facturación" creada y tag del cliente solo en el ingreso
      const category = (await getDb().categories.toArray()).find((c) => c.name === "Facturación");
      expect(category?.kind).toBe("income");
      expect(own.categoryId).toBe(category?.id);
      expect(await getDb().transactionTags.toArray()).toEqual([{ transactionId: own.id, tagId: tag.id }]);
    });

    it("todo va por el outbox: factura, tres patas y los dos pasivos", async () => {
      const { invoice } = await issued();
      await getDb().outbox.clear();
      await invoicesRepo.collect(invoice.id, collectParams);
      const entries = await getDb().outbox.toArray();
      expect(entries.filter((e) => e.table === "transactions" && e.op === "insert")).toHaveLength(3);
      expect(entries.filter((e) => e.table === "accounts" && e.op === "insert")).toHaveLength(2);
      expect(entries.filter((e) => e.table === "invoices" && e.op === "update")).toHaveLength(1);
      expect(entries.filter((e) => e.table === "transaction_tags")).toHaveLength(1);
    });

    it("exento y sin socio: solo el ingreso, sin pata de impuesto ni de socio", async () => {
      const account = await makeAccount();
      const tag = await tagsRepo.create(HH, "Cliente");
      const inv = await invoicesRepo.create(HH, USER, input(account.id, { clientTagId: tag.id, taxRateBps: 0 }));
      const { legs } = await invoicesRepo.collect(inv.id, collectParams);
      expect(legs.map((l) => l.invoiceLeg)).toEqual(["own"]);
      expect(await balance(account.id)).toBe(100_000n);
    });

    it("socio al 100 %: sin ingreso propio", async () => {
      const { invoice } = await issued({ partnerShareBps: 10_000 });
      const { legs } = await invoicesRepo.collect(invoice.id, collectParams);
      expect(legs.map((l) => l.invoiceLeg).sort()).toEqual(["partner", "tax"]);
    });

    it("partner_amount = 0 con neto chico: no genera pata de socio", async () => {
      const { invoice } = await issued({ netAmount: 1n, partnerShareBps: 1, taxRateBps: 0 });
      expect(invoice.partnerAmount).toBe(0n);
      const { legs } = await invoicesRepo.collect(invoice.id, collectParams);
      expect(legs.map((l) => l.invoiceLeg)).toEqual(["own"]);
    });

    it("la fecha elegida (no hoy) se guarda a mediodía UTC", async () => {
      const { invoice } = await issued();
      const { legs, invoice: collected } = await invoicesRepo.collect(invoice.id, { ...collectParams, collectedOn: "2026-11-20" });
      expect(new Set(legs.map((l) => l.occurredAt))).toEqual(new Set(["2026-11-20T12:00:00.000Z"]));
      expect(collected.collectedAt).toBe("2026-11-20T12:00:00.000Z");
    });

    it("guardas: borrador, ya cobrada, cuenta archivada y socio archivado no escriben nada", async () => {
      const account = await makeAccount();
      const draft = await invoicesRepo.create(HH, USER, input(account.id, { number: null, clientTagId: null }));
      await expect(invoicesRepo.collect(draft.id, collectParams)).rejects.toMatchObject({ code: "invalidStatus" });

      const { invoice } = await issued();
      await invoicesRepo.collect(invoice.id, collectParams);
      await expect(invoicesRepo.collect(invoice.id, collectParams)).rejects.toMatchObject({ code: "invalidStatus" });

      const { account: acc3, invoice: inv3, partner } = await issued({ number: "A-3" });
      const before = await outboxCount();
      await accountsRepo.archive(acc3.id);
      const afterArchive = await outboxCount();
      await expect(invoicesRepo.collect(inv3.id, collectParams)).rejects.toMatchObject({ code: "accountArchived" });
      await accountsRepo.unarchive(acc3.id);
      await getDb().invoicePartners.update(partner.id, { archivedAt: new Date().toISOString() });
      const beforePartner = await outboxCount();
      await expect(invoicesRepo.collect(inv3.id, collectParams)).rejects.toMatchObject({ code: "partnerArchived" });
      expect(afterArchive).toBe(before + 1);
      expect(await outboxCount()).toBe(beforePartner);
    });

    it("cobrar en otra cuenta solo si es de la misma moneda", async () => {
      const { invoice } = await issued();
      const other = await makeAccount({ name: "Otra" });
      const usd = await makeAccount({ name: "USD", currencyCode: "USD" });
      await expect(invoicesRepo.collect(invoice.id, { ...collectParams, accountId: usd.id })).rejects.toMatchObject({ code: "currencyMismatch" });
      const { invoice: collected } = await invoicesRepo.collect(invoice.id, { ...collectParams, accountId: other.id });
      expect(collected.accountId).toBe(other.id);
      expect(await balance(other.id)).toBe(122_000n);
    });

    it("sin cotización a la moneda base: pending, nunca rate 1", async () => {
      const usd = await makeAccount({ currencyCode: "USD" });
      const tag = await tagsRepo.create(HH, "Cliente");
      const inv = await invoicesRepo.create(HH, USER, input(usd.id, { clientTagId: tag.id, taxRateBps: 0 }));
      const { legs } = await invoicesRepo.collect(inv.id, collectParams);
      expect(legs[0]!.fxRate).toBeNull();
      expect(legs[0]!.fxSource).toBe("pending");
      expect(legs[0]!.amountBase).toBeNull();
    });
  });

  describe("C07 — pasivos: crear, desarchivar o restaurar sin abortar el cobro", () => {
    it("cobrar con el pasivo archivado lo desarchiva; soft-borrado lo restaura", async () => {
      const { invoice, partner } = await issued();
      await invoicesRepo.collect(invoice.id, collectParams);
      await invoicesRepo.undoCollect(invoice.id, { userId: USER, role: "member" });
      const taxId = taxLiabilityId(HH, "UYU");
      const partnerId = partnerLiabilityId(partner.id, "UYU");

      // archivado (saldo 0 tras deshacer)
      await accountsRepo.archive(taxId);
      expect((await accountsRepo.get(taxId))?.archivedAt).not.toBeNull();
      // soft-borrado por un camino viejo, directo en Dexie
      await getDb().accounts.update(partnerId, { deletedAt: new Date().toISOString() });

      const { legs } = await invoicesRepo.collect(invoice.id, collectParams);
      expect(legs).toHaveLength(3);
      expect((await accountsRepo.get(taxId))?.archivedAt).toBeNull();
      expect((await accountsRepo.get(partnerId))?.deletedAt).toBeNull();
      expect(await balance(taxId)).toBe(-22_000n);
      expect(await balance(partnerId)).toBe(-50_000n);
      // un único pasivo por (hogar, moneda): no se duplicó
      expect((await getDb().accounts.toArray()).filter((a) => a.kind === "payable")).toHaveLength(2);
    });
  });

  describe("atomicidad del cobro", () => {
    it("una falla a mitad (el enqueue de la 3.ª pata) no deja nada: patas, pasivos, outbox, saldos ni cambios en la factura", async () => {
      const { account, invoice } = await issued();
      const outboxBefore = await getDb().outbox.toArray();
      const invoiceBefore = await invoicesRepo.get(invoice.id);

      const realEnqueue = outbox.enqueue.bind(outbox);
      let legInserts = 0;
      const spy = vi.spyOn(outbox, "enqueue").mockImplementation(async (entry) => {
        if (entry.table === "transactions" && ++legInserts === 3) throw new Error("boom: se cortó a mitad del cobro");
        return realEnqueue(entry);
      });
      try {
        await expect(invoicesRepo.collect(invoice.id, collectParams)).rejects.toThrow("boom");
      } finally {
        spy.mockRestore();
      }
      expect(legInserts).toBe(3);

      expect(await getDb().transactions.count()).toBe(0);
      expect(await getDb().transactionTags.count()).toBe(0);
      expect((await getDb().accounts.toArray()).filter((a) => a.kind === "payable")).toHaveLength(0);
      expect(await getDb().outbox.toArray()).toEqual(outboxBefore);
      expect(await getDb().categories.count()).toBe(0); // la categoría "Facturación" tampoco quedó
      expect(await balance(account.id)).toBe(0n);
      expect(await invoicesRepo.get(invoice.id)).toEqual(invoiceBefore);

      // Y el cobro se puede reintentar entero.
      const { legs } = await invoicesRepo.collect(invoice.id, collectParams);
      expect(legs).toHaveLength(3);
    });
  });

  it("una emitida que queda sin cliente (se borró su tag) sigue emitida al editarla", async () => {
    const { invoice, tag } = await issued();
    await tagsRepo.remove(tag.id);
    const cleared = await invoicesRepo.get(invoice.id);
    expect(cleared?.clientTagId).toBeNull();
    const edited = await invoicesRepo.update(invoice.id, input(invoice.accountId!, { clientTagId: null, partnerId: invoice.partnerId, partnerShareBps: 5000, note: "x" }), labels);
    expect(edited.status).toBe("issued");
    // y se puede cobrar sin cliente
    const { legs } = await invoicesRepo.collect(invoice.id, collectParams);
    expect(legs.find((l) => l.invoiceLeg === "own")).toBeDefined();
    expect(await getDb().transactionTags.count()).toBe(0);
  });

  describe("deshacer el cobro (C11, opción A)", () => {
    it("un no autor que no es owner ni admin recibe el error tipado y no se escribe nada", async () => {
      const { account, invoice } = await issued();
      await invoicesRepo.collect(invoice.id, collectParams);
      const outboxBefore = await outboxCount();
      const legsBefore = await getDb().transactions.toArray();
      const balanceBefore = await balance(account.id);

      const error = await invoicesRepo.undoCollect(invoice.id, { userId: OTHER, role: "member" }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(UndoCollectNotAllowedError);
      expect((error as UndoCollectNotAllowedError).collectorIds).toEqual([USER]);

      expect(await outboxCount()).toBe(outboxBefore);
      expect(await getDb().transactions.toArray()).toEqual(legsBefore);
      expect(await balance(account.id)).toBe(balanceBefore);
      expect((await invoicesRepo.get(invoice.id))?.status).toBe("collected");
    });

    it("un viewer tampoco, ni siendo el autor", async () => {
      expect(canUndoCollect([{ createdBy: USER }], { userId: USER, role: "viewer" })).toBe(false);
    });

    it("quien cobró y un admin pueden: soft-borra las patas y la factura vuelve a pendiente", async () => {
      for (const actor of [{ userId: USER, role: "member" as const }, { userId: OTHER, role: "admin" as const }, { userId: OTHER, role: "owner" as const }]) {
        await getDb().delete();
        resetDbForTests(`perze-test-invoices-${crypto.randomUUID()}`);
        const { account, invoice } = await issued();
        await invoicesRepo.collect(invoice.id, collectParams);
        const undone = await invoicesRepo.undoCollect(invoice.id, actor);
        expect(undone.status).toBe("issued");
        expect(undone.collectedAt).toBeNull();
        expect(await invoicesRepo.listLegs(invoice.id)).toHaveLength(0);
        expect((await getDb().transactions.toArray()).every((t) => t.deletedAt !== null)).toBe(true);
        expect(await balance(account.id)).toBe(0n);
        expect(await balance(taxLiabilityId(HH, "UYU"))).toBe(0n);
      }
    });

    it("se puede volver a cobrar después de deshacer", async () => {
      const { account, invoice } = await issued();
      await invoicesRepo.collect(invoice.id, collectParams);
      await invoicesRepo.undoCollect(invoice.id, { userId: USER, role: "member" });
      await invoicesRepo.collect(invoice.id, collectParams);
      expect(await balance(account.id)).toBe(122_000n);
      expect(await invoicesRepo.listLegs(invoice.id)).toHaveLength(3);
    });
  });

  describe("vista previa del cobro", () => {
    it("planCollection coincide con las patas que escribe collect (mismo input, mismos montos)", async () => {
      const { invoice } = await issued();
      const row = (await invoicesRepo.get(invoice.id))!;
      const collectable = toCollectableInvoice(row)!;
      const ids = { tax: taxLiabilityId(collectable.householdId, collectable.currencyCode), partner: collectable.partnerId === null ? null : partnerLiabilityId(collectable.partnerId, collectable.currencyCode) };
      const { legs: planned, summary } = planCollection(collectable, ids, "2026-11-20T12:00:00.000Z");
      const { legs } = await invoicesRepo.collect(invoice.id, { ...collectParams, collectedOn: "2026-11-20" });
      expect(legs.map((l) => ({ leg: l.invoiceLeg, accountId: l.accountId, counterAccountId: l.counterAccountId, amount: l.amount }))).toEqual(
        planned.map((p) => ({ leg: p.leg, accountId: p.accountId, counterAccountId: p.counterAccountId, amount: p.amount }))
      );
      expect(summary.accountTotal).toBe(legs.reduce((sum, l) => sum + l.amount, 0n));
      expect(summary).toMatchObject({ accountTotal: 122_000n, own: 50_000n, tax: 22_000n, partner: 50_000n });
    });
  });

  describe("rehacer cobro", () => {
    it("checkLegs detecta una pata cambiada por fuera del repo y redoCollect las regenera con la fecha original", async () => {
      const { invoice } = await issued();
      const { invoice: collected, legs } = await invoicesRepo.collect(invoice.id, { ...collectParams, collectedOn: "2026-11-20" });
      expect((await invoicesRepo.checkLegs(invoice.id)).consistent).toBe(true);

      // Una PWA vieja o SQL: baja el monto de la pata de impuesto sin pasar por la guarda.
      const tax = legs.find((l) => l.invoiceLeg === "tax")!;
      await getDb().transactions.update(tax.id, { amount: 1n, counterAmount: 1n });
      const check = await invoicesRepo.checkLegs(invoice.id);
      expect(check.consistent).toBe(false);
      expect(check.differences).toEqual([{ leg: "tax", reason: "changed", fields: ["amount", "counterAmount"] }]);
      // El aviso de rehacer: monto esperado (de planLegs) y monto actual de la pata cambiada.
      expect(check.rows).toEqual([{ leg: "tax", reason: "changed", expected: 22_000n, actual: 1n }]);

      await invoicesRepo.redoCollect(invoice.id, { household, actor: { userId: USER, role: "member" }, labels });
      expect((await invoicesRepo.checkLegs(invoice.id)).consistent).toBe(true);
      const live = await invoicesRepo.listLegs(invoice.id);
      expect(live).toHaveLength(3);
      expect(live.every((l) => l.occurredAt === collected.collectedAt)).toBe(true);
      expect((await invoicesRepo.get(invoice.id))?.status).toBe("collected");
      expect(live.map((l) => l.amount).sort()).toEqual([22_000n, 50_000n, 50_000n]);
    });

    it("sin permiso: error tipado ANTES de prepareCollection — ni categoría nueva, ni outbox, ni patas tocadas", async () => {
      const { invoice } = await issued();
      await invoicesRepo.collect(invoice.id, collectParams);
      // Sin la categoría "Facturación": si el permiso se validara después, redo la volvería a crear.
      await getDb().categories.clear();
      const outboxBefore = await getDb().outbox.toArray();
      const legsBefore = await getDb().transactions.toArray();
      const invoiceBefore = await invoicesRepo.get(invoice.id);

      await expect(invoicesRepo.redoCollect(invoice.id, { household, actor: { userId: OTHER, role: "member" }, labels })).rejects.toBeInstanceOf(UndoCollectNotAllowedError);

      expect(await getDb().categories.count()).toBe(0);
      expect(await getDb().outbox.toArray()).toEqual(outboxBefore);
      expect(await getDb().transactions.toArray()).toEqual(legsBefore);
      expect(await invoicesRepo.get(invoice.id)).toEqual(invoiceBefore);
    });

    it("reusa el rate congelado y su fxResolvedAt de las patas viejas, sin resolver de nuevo", async () => {
      const usdBase = { ...household, baseCurrency: "USD" } as HouseholdRow;
      const { invoice } = await issued();
      const { legs } = await invoicesRepo.collect(invoice.id, { ...collectParams, household: usdBase });
      expect(legs.every((l) => l.fxRate === null)).toBe(true); // sin cotización al cobrar
      // El rate llegó después (resuelto a mano sobre las patas): 1 UYU = 0,025 USD.
      for (const l of legs) await getDb().transactions.update(l.id, { fxRate: 25_000_000_000n, fxSource: "manual", fxProvider: "manual", fxResolvedAt: "2026-12-02T15:00:00.000Z", amountBase: l.amount / 40n });

      const { legs: redone } = await invoicesRepo.redoCollect(invoice.id, { household: usdBase, actor: { userId: USER, role: "member" }, labels });
      expect(redone).toHaveLength(3);
      for (const l of redone) {
        expect(l).toMatchObject({ fxRate: 25_000_000_000n, fxSource: "manual", fxProvider: "manual", fxResolvedAt: "2026-12-02T15:00:00.000Z" });
      }
      expect(redone.find((l) => l.invoiceLeg === "own")!.amountBase).toBe(1_250n);
    });
  });

  describe("editar una cobrada", () => {
    it("cambiar el número reescribe la nota de las patas en la misma operación (C19)", async () => {
      const { invoice } = await issued();
      await invoicesRepo.collect(invoice.id, collectParams);
      const updated = await invoicesRepo.update(invoice.id, input(invoice.accountId!, { number: "A-99", clientTagId: invoice.clientTagId, partnerId: invoice.partnerId, partnerShareBps: 5000, note: "nota" }), labels);
      expect(updated.number).toBe("A-99");
      expect(updated.status).toBe("collected");
      const legs = await invoicesRepo.listLegs(invoice.id);
      expect(legs.map((l) => l.note)).toEqual(["Factura A-99", "Factura A-99", "Factura A-99"]);
    });

    it("cualquier otro campo está bloqueado", async () => {
      const { invoice } = await issued();
      await invoicesRepo.collect(invoice.id, collectParams);
      const same = input(invoice.accountId!, { clientTagId: invoice.clientTagId, partnerId: invoice.partnerId, partnerShareBps: 5000 });
      await expect(invoicesRepo.update(invoice.id, { ...same, netAmount: 5n }, labels)).rejects.toMatchObject({ code: "collectedLocked" });
      await expect(invoicesRepo.update(invoice.id, { ...same, taxOverride: 1n }, labels)).rejects.toMatchObject({ code: "collectedLocked" });
    });

    it("una cobrada no se borra ni se anula; una pata no se borra por fuera de la factura", async () => {
      const { invoice } = await issued();
      const { legs } = await invoicesRepo.collect(invoice.id, collectParams);
      await expect(invoicesRepo.softDelete(invoice.id)).rejects.toBeInstanceOf(InvoiceError);
      // Anular una cobrada propone la salida (deshacer el cobro) con su propio mensaje.
      await expect(invoicesRepo.markVoid(invoice.id)).rejects.toMatchObject({ code: "voidCollected" });
      await expect(transactionsRepo.softDelete(legs[0]!.id)).rejects.toBeInstanceOf(GeneratedTransactionLockedError);
    });
  });

  it("las patas generadas no se tocan: monto y borrado se rechazan, categoría y nota se permiten (C10)", async () => {
    const { invoice } = await issued();
    const { legs } = await invoicesRepo.collect(invoice.id, collectParams);
    const own: TransactionRow = legs.find((l) => l.invoiceLeg === "own")!;
    await expect(transactionsRepo.update(own.id, { amount: 1n })).rejects.toBeInstanceOf(GeneratedTransactionLockedError);
    await transactionsRepo.update(own.id, { note: "otra nota", categoryId: null });
    expect((await transactionsRepo.get(own.id))?.note).toBe("otra nota");
  });
});
