import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import { outbox } from "../offline/outbox";
import { accountsRepo } from "../repos/accounts-repo";
import { householdsRepo } from "../repos/households-repo";
import { invoicesRepo, type InvoiceLabels } from "../repos/invoices-repo";
import { invoicePartnersRepo } from "../repos/invoice-partners-repo";
import { transactionsRepo } from "../repos/transactions-repo";
import { seedDemoHousehold } from "./demo-household";
import { seedDemoInvoicing } from "./demo-invoicing";
import type { HouseholdRow } from "../db/schema";

const labels: InvoiceLabels = {
  incomeCategoryName: "Facturación",
  taxLiabilityName: "Impuesto a pagar",
  partnerLiabilityName: (name) => `Parte de ${name}`,
  legNote: (n) => `Factura ${n}`,
};

async function demoHousehold(): Promise<HouseholdRow> {
  const { householdId } = await seedDemoHousehold();
  const household = await householdsRepo.get(householdId);
  if (!household) throw new Error("household de demo ausente");
  return household;
}

describe("seedDemoInvoicing", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-seed-invoicing-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("siembra un borrador, una pendiente y una cobrada con datos genéricos", async () => {
    const household = await demoHousehold();
    expect(await seedDemoInvoicing(household, labels)).toBe(true);

    const invoices = await invoicesRepo.list(household.id);
    expect(invoices.map((i) => i.status).sort()).toEqual(["collected", "draft", "issued"]);

    const tags = await getDb().tags.where("householdId").equals(household.id).toArray();
    expect(tags.map((t) => t.name)).toEqual(["Cliente Ejemplo"]);
    const partners = await invoicePartnersRepo.list(household.id);
    expect(partners.map((p) => p.name)).toEqual(["Socia Ejemplo"]);
  });

  it("la cobrada genera sus patas por la lógica de collect: ingreso propio, IVA y parte de la socia", async () => {
    const household = await demoHousehold();
    await seedDemoInvoicing(household, labels);

    const collected = (await invoicesRepo.list(household.id, { status: "collected" }))[0];
    expect(collected).toBeDefined();
    const legs = await getDb().transactions.where("invoiceId").equals(collected!.id).toArray();
    expect(legs.map((l) => l.invoiceLeg).sort()).toEqual(["own", "partner", "tax"]);
    expect((await invoicesRepo.checkLegs(collected!.id)).consistent).toBe(true);

    const payables = (await accountsRepo.list(household.id)).filter((a) => a.kind === "payable");
    expect(payables).toHaveLength(2);
    // Una sola factura cobrada: cada pasivo debe lo que dejó (el saldo de un pasivo es negativo).
    const owed = payables.map((a) => -a.currentBalance).sort((a, b) => Number(a - b));
    const expected: bigint[] = [collected!.taxAmount ?? 0n, collected!.partnerAmount ?? 0n];
    expect(owed).toEqual(expected.sort((a, b) => Number(a - b)));
  });

  it("es idempotente: sembrar dos veces no duplica nada", async () => {
    const household = await demoHousehold();
    await seedDemoInvoicing(household, labels);
    const txBefore = (await transactionsRepo.list(household.id)).length;

    expect(await seedDemoInvoicing(household, labels)).toBe(false);
    expect(await invoicesRepo.list(household.id)).toHaveLength(3);
    expect((await transactionsRepo.list(household.id)).length).toBe(txBefore);
    expect(await invoicePartnersRepo.list(household.id)).toHaveLength(1);
  });

  it("no encola nada en el outbox (la demo es 100% local)", async () => {
    const household = await demoHousehold();
    await seedDemoInvoicing(household, labels);
    expect(await outbox.count()).toBe(0);
  });

  it("cobra en una cuenta compartida del hogar; si no hay ninguna, crea una", async () => {
    const household = await demoHousehold();
    for (const a of await accountsRepo.list(household.id)) {
      await getDb().accounts.put({ ...a, visibility: "private" });
    }
    await seedDemoInvoicing(household, labels);

    const shared = (await accountsRepo.list(household.id)).filter((a) => a.visibility === "household" && a.kind !== "payable");
    expect(shared.map((a) => a.name)).toEqual(["Cuenta compartida"]);
    const collected = (await invoicesRepo.list(household.id, { status: "collected" }))[0];
    expect(collected?.accountId).toBe(shared[0]?.id);
  });

  it("un fallo a mitad de la siembra no deja nada: ni cliente, ni socio, ni facturas, ni marca", async () => {
    const household = await demoHousehold();
    const db = getDb();
    const before = {
      accounts: await db.accounts.count(),
      transactions: await db.transactions.count(),
      categories: await db.categories.count(),
    };
    const spy = vi.spyOn(invoicesRepo, "collect").mockRejectedValueOnce(new Error("boom"));
    await expect(seedDemoInvoicing(household, labels)).rejects.toThrow("boom");
    spy.mockRestore();

    expect(await db.tags.count()).toBe(0);
    expect(await db.invoicePartners.count()).toBe(0);
    expect(await db.invoices.count()).toBe(0);
    expect(await db.meta.get("demo:invoicing-seeded")).toBeUndefined();
    expect(await db.accounts.count()).toBe(before.accounts);
    expect(await db.transactions.count()).toBe(before.transactions);
    expect(await db.categories.count()).toBe(before.categories);

    // Y la siguiente siembra sale completa.
    expect(await seedDemoInvoicing(household, labels)).toBe(true);
    expect(await invoicesRepo.list(household.id)).toHaveLength(3);
  });

  it("un doble toggle simultáneo siembra una sola vez", async () => {
    const household = await demoHousehold();
    const [a, b] = await Promise.all([seedDemoInvoicing(household, labels), seedDemoInvoicing(household, labels)]);
    expect(a).toBe(b);
    expect(await invoicesRepo.list(household.id)).toHaveLength(3);
    expect(await invoicePartnersRepo.list(household.id)).toHaveLength(1);
  });
});
