import { describe, expect, it } from "vitest";
import { invoiceEntryLabel, payableEntry, type PayableHistoryTx } from "./payable-history";

function tx(overrides: Partial<PayableHistoryTx>): PayableHistoryTx {
  return { id: "t", kind: "transfer", accountId: "tax", counterAccountId: "bank", amount: 1_100_000n, counterAmount: null, currencyCode: "UYU", counterCurrencyCode: null, amountBase: 1_100_000n, invoiceId: null, invoiceLeg: null, note: null, ...overrides };
}
const labels = { invoice: (n: string) => `Factura ${n}`, invoiceWithClient: (n: string, c: string) => `Factura ${n} · ${c}`, invoiceBare: "Factura" };

describe("payableEntry", () => {
  it("a collection leg (transfer out of the payable) adds to what is owed and links to its invoice", () => {
    const entry = payableEntry(tx({ invoiceId: "inv-39", invoiceLeg: "tax" }), "tax");
    expect(entry).toEqual({ type: "invoice", invoiceId: "inv-39", amount: 1_100_000n, direction: "add" });
  });

  it("a payment (transfer into the payable) subtracts, and it is not tied to an invoice", () => {
    const entry = payableEntry(tx({ accountId: "bank", counterAccountId: "tax", amount: 700_000n }), "tax");
    expect(entry).toEqual({ type: "payment", invoiceId: null, amount: 700_000n, direction: "sub" });
  });

  it("a payment is shown in the liability currency across currencies", () => {
    const entry = payableEntry(tx({ accountId: "usd", counterAccountId: "tax", amount: 1_000n, currencyCode: "USD", counterAmount: 40_000n, counterCurrencyCode: "UYU" }), "tax");
    expect(entry?.amount).toBe(40_000n);
  });

  it("an adjustment on the payable is neither an invoice nor a payment", () => {
    const entry = payableEntry(tx({ kind: "adjustment", accountId: "tax", counterAccountId: null, amount: -50_000n }), "tax");
    expect(entry).toMatchObject({ type: "other", direction: "add", amount: 50_000n });
  });

  it("is null for a movement that does not touch this payable", () => {
    expect(payableEntry(tx({ accountId: "bank", counterAccountId: "other" }), "tax")).toBeNull();
  });
});

describe("invoiceEntryLabel", () => {
  it("is 'Factura N · cliente' when the invoice is in cache", () => {
    expect(invoiceEntryLabel({ number: "0039" }, "Empresa Ejemplo", "Factura 0039", labels)).toBe("Factura 0039 · Empresa Ejemplo");
  });

  it("is 'Factura N' when the invoice has no client", () => {
    expect(invoiceEntryLabel({ number: " 0038 " }, undefined, null, labels)).toBe("Factura 0038");
  });

  it("falls back to the note written at collection when the invoice is not in cache", () => {
    expect(invoiceEntryLabel(undefined, undefined, "Factura 0035", labels)).toBe("Factura 0035");
  });

  it("is a bare 'Factura' with neither invoice nor note", () => {
    expect(invoiceEntryLabel(undefined, undefined, null, labels)).toBe("Factura");
    expect(invoiceEntryLabel({ number: null }, undefined, "  ", labels)).toBe("Factura");
  });
});
