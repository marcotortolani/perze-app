import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db/client";
import { accountsRepo } from "@/lib/repos/accounts-repo";
import { invoicesRepo } from "@/lib/repos/invoices-repo";
import { accountHasInvoices, visibilityChangeBlocked } from "./account-visibility-guard";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

describe("visibilityChangeBlocked", () => {
  it("con facturas, pasar a privada se bloquea; seguir compartida no", () => {
    expect(visibilityChangeBlocked("private", true)).toBe(true);
    expect(visibilityChangeBlocked("household", true)).toBe(false);
  });

  it("sin facturas no se bloquea nada", () => {
    expect(visibilityChangeBlocked("private", false)).toBe(false);
  });
});

describe("accountHasInvoices", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-invoice-guard-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await getDb().delete();
  });

  async function account() {
    return accountsRepo.create({
      householdId: "hh",
      ownerId: "u1",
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
      createdBy: "u1",
    });
  }

  it("detecta una factura viva que cobra en la cuenta y deja de verla al borrarla", async () => {
    const acc = await account();
    expect(await accountHasInvoices(acc.id)).toBe(false);
    const invoice = await invoicesRepo.create("hh", "u1", {
      number: "A-1",
      clientTagId: null,
      issuedOn: "2026-12-01",
      accountId: acc.id,
      netAmount: 100_000n,
      taxRateBps: 2200,
      taxOverride: null,
      partnerId: null,
      partnerShareBps: null,
      note: null,
    });
    expect(await accountHasInvoices(acc.id)).toBe(true);
    await invoicesRepo.softDelete(invoice.id);
    expect(await accountHasInvoices(acc.id)).toBe(false);
  });
});
