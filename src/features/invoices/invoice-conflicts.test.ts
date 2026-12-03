import { describe, expect, it } from "vitest";
import { summarizeInvoiceConflictSide } from "./invoice-conflicts";

describe("summarizeInvoiceConflictSide — Sincronización", () => {
  it("lee la versión local (camelCase, bigint) y la del servidor (snake_case, string o número)", () => {
    const local = summarizeInvoiceConflictSide("invoices", { number: "0044", totalAmount: 122_000n, currencyCode: "UYU", status: "issued" });
    const server = summarizeInvoiceConflictSide("invoices", { number: " 0044 ", total_amount: "122000", currency_code: "UYU", status: "collected" });
    expect(local).toEqual({ title: "0044", total: 122_000n, currency: "UYU", status: "issued" });
    expect(server).toEqual({ title: "0044", total: 122_000n, currency: "UYU", status: "collected" });
    expect(summarizeInvoiceConflictSide("invoices", { total_amount: 5 }).total).toBe(5n);
  });

  it("un total ausente o que no es un entero seguro queda en null, no en un 0 inventado", () => {
    expect(summarizeInvoiceConflictSide("invoices", {}).total).toBeNull();
    expect(summarizeInvoiceConflictSide("invoices", { total_amount: 1.5 }).total).toBeNull();
    expect(summarizeInvoiceConflictSide("invoices", { total_amount: 2 ** 60 }).total).toBeNull();
    expect(summarizeInvoiceConflictSide("invoices", { totalAmount: "abc" }).total).toBeNull();
  });

  it("un socio muestra su nombre y nada más", () => {
    expect(summarizeInvoiceConflictSide("invoice_partners", { name: "Socio A", total_amount: "9" })).toEqual({ title: "Socio A", total: null, currency: null, status: null });
  });
});
