import { describe, expect, it } from "vitest";
import { currencyAfterAccountChange, currencyForAccount } from "./account-currency";

const usd = { id: "usd", currencyCode: "USD" };
const uyu = { id: "uyu", currencyCode: "UYU" };

const txs = [
  // Cuenta USD donde se suele cargar en pesos.
  { accountId: "usd", createdAt: "2026-02-01T00:00:00Z", kind: "expense" as const, currencyCode: "USD", originalCurrency: "UYU", deletedAt: null },
  { accountId: "uyu", createdAt: "2026-01-01T00:00:00Z", kind: "expense" as const, currencyCode: "UYU", originalCurrency: null, deletedAt: null },
];

describe("currencyForAccount", () => {
  it("devuelve la moneda recordada si difiere de la de la cuenta", () => {
    expect(currencyForAccount(usd, txs)).toBe("UYU");
  });
  it('devuelve "" si coincide con la de la cuenta o no hay historial', () => {
    expect(currencyForAccount(uyu, txs)).toBe("");
    expect(currencyForAccount({ id: "new", currencyCode: "EUR" }, txs)).toBe("");
  });
});

describe("currencyAfterAccountChange", () => {
  it("aplica la moneda de la cuenta nueva si no se tocó a mano", () => {
    expect(currencyAfterAccountChange({ touchedByHand: false, current: "", account: usd, transactions: txs })).toBe("UYU");
    expect(currencyAfterAccountChange({ touchedByHand: false, current: "UYU", account: uyu, transactions: txs })).toBe("");
  });
  it("respeta la moneda si se tocó a mano", () => {
    expect(currencyAfterAccountChange({ touchedByHand: true, current: "EUR", account: usd, transactions: txs })).toBe("EUR");
  });
});
