import { describe, expect, it } from "vitest";
import type { AccountRow, InvoicePartnerRow, InvoiceRow } from "@/lib/db/schema";
import { canDeleteInvoice, daysSince, groupInvoices, liabilityRows, summarizePending } from "./invoice-list";
import { partnerLiabilityId, taxLiabilityId } from "./liability-accounts";

function inv(id: string, patch: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id,
    householdId: "h1",
    status: "issued",
    number: id,
    clientTagId: null,
    issuedOn: "2026-12-01",
    accountId: "acc",
    currencyCode: "UYU",
    netAmount: 10000n,
    taxRateBps: 2200,
    taxAmount: 2200n,
    taxOverridden: false,
    totalAmount: 12200n,
    partnerId: null,
    partnerShareBps: null,
    partnerAmount: 0n,
    note: null,
    collectedAt: null,
    createdBy: "u1",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    deletedAt: null,
    clientRev: 1,
    ...patch,
  };
}

describe("groupInvoices", () => {
  it("separa por estado, deja afuera las borradas y ordena de la más nueva a la más vieja", () => {
    const groups = groupInvoices([
      inv("a", { issuedOn: "2026-11-01" }),
      inv("b", { issuedOn: "2026-12-01" }),
      inv("c", { status: "draft", issuedOn: null }),
      inv("d", { status: "collected", collectedAt: "2026-12-02T12:00:00.000Z" }),
      inv("e", { status: "void" }),
      inv("f", { deletedAt: "2026-12-02T00:00:00.000Z" }),
    ]);
    expect(groups.pending.map((i) => i.id)).toEqual(["b", "a"]);
    expect(groups.drafts.map((i) => i.id)).toEqual(["c"]);
    expect(groups.collected.map((i) => i.id)).toEqual(["d"]);
    expect(groups.voided.map((i) => i.id)).toEqual(["e"]);
  });
});

describe("summarizePending (C18)", () => {
  it("el héroe es la moneda base y las otras quedan aparte, sin convertir", () => {
    const summary = summarizePending(
      [inv("a"), inv("b", { totalAmount: 5000n, taxAmount: 900n }), inv("c", { currencyCode: "USD", totalAmount: 122000n, taxAmount: 22000n })],
      "UYU"
    );
    expect(summary?.count).toBe(3);
    expect(summary?.hero).toEqual({ amount: 17200n, currency: "UYU" });
    expect(summary?.others).toEqual([{ amount: 122000n, currency: "USD" }]);
    expect(summary?.tax).toEqual([
      { amount: 3100n, currency: "UYU" },
      { amount: 22000n, currency: "USD" },
    ]);
  });

  it("sin pendientes en la base, el héroe pasa a la moneda de mayor monto", () => {
    const summary = summarizePending(
      [inv("a", { currencyCode: "USD", totalAmount: 100n }), inv("b", { currencyCode: "EUR", totalAmount: 900n }), inv("c", { currencyCode: "EUR", totalAmount: 100n })],
      "UYU"
    );
    expect(summary?.hero).toEqual({ amount: 1000n, currency: "EUR" });
    expect(summary?.others).toEqual([{ amount: 100n, currency: "USD" }]);
  });

  it("un exento no suma línea de IVA y sin emitidas no hay resumen", () => {
    expect(summarizePending([inv("a", { taxAmount: 0n, totalAmount: 10000n })], "UYU")?.tax).toEqual([]);
    expect(summarizePending([], "UYU")).toBeNull();
  });
});

describe("liabilityRows (sección A pagar)", () => {
  function payable(id: string, currentBalance: bigint, patch: Partial<AccountRow> = {}): AccountRow {
    return { id, householdId: "h1", name: "x", kind: "payable", currencyCode: "UYU", currentBalance, deletedAt: null, ...patch } as AccountRow;
  }
  const partner = { id: "p1", name: "Socio A" } as InvoicePartnerRow;

  it("reconoce el impuesto y al socio por su id determinista y muestra lo que se debe en positivo", () => {
    const rows = liabilityRows(
      [payable(partnerLiabilityId("p1", "UYU"), -3500000n), payable(taxLiabilityId("h1", "UYU"), -1540000n)],
      [partner],
      "h1"
    );
    expect(rows.map((r) => [r.kind, r.owed])).toEqual([
      ["tax", 1540000n],
      ["partner", 3500000n],
    ]);
    expect(rows[1]?.partnerName).toBe("Socio A");
  });

  it("un pasivo a favor (saldo positivo) se lista con owed en 0 y el monto en credit, nunca negativo", () => {
    const rows = liabilityRows([payable(taxLiabilityId("h1", "UYU"), 460_000n), payable(partnerLiabilityId("p1", "UYU"), -3_500_000n)], [partner], "h1");
    expect(rows.map((r) => [r.kind, r.owed, r.credit])).toEqual([
      ["tax", 0n, 460_000n],
      ["partner", 3_500_000n, 0n],
    ]);
  });

  it("un pasivo en cero o borrado no se lista: la sección aparece solo si hay algo que pagar", () => {
    expect(liabilityRows([payable(taxLiabilityId("h1", "UYU"), 0n), payable("z", -1n, { deletedAt: "2026-12-01T00:00:00.000Z" })], [], "h1")).toEqual([]);
    expect(liabilityRows([{ id: "w", kind: "cash", currentBalance: 5n, deletedAt: null } as AccountRow], [], "h1")).toEqual([]);
  });
});

describe("daysSince", () => {
  it("cuenta días de calendario, también entre meses y años", () => {
    expect(daysSince("2026-12-01", "2026-12-03")).toBe(2);
    expect(daysSince("2026-11-30", "2026-12-01")).toBe(1);
    expect(daysSince("2025-12-31", "2026-01-01")).toBe(1);
  });
  it("una fecha futura da 0, no negativo", () => {
    expect(daysSince("2026-12-10", "2026-12-03")).toBe(0);
  });
});

describe("canDeleteInvoice", () => {
  it("solo borradores y anuladas se eliminan; emitidas y cobradas no", () => {
    expect(canDeleteInvoice("draft")).toBe(true);
    expect(canDeleteInvoice("void")).toBe(true);
    expect(canDeleteInvoice("issued")).toBe(false);
    expect(canDeleteInvoice("collected")).toBe(false);
  });
});
