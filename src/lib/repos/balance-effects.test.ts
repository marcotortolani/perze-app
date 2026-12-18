import { describe, expect, it } from "vitest";
import { computeTransactionEffects, mergeEffectsByAccount, reverseEffects } from "./balance-effects";

describe("computeTransactionEffects", () => {
  it("expense baja el saldo de la cuenta", () => {
    expect(
      computeTransactionEffects({
        kind: "expense",
        amount: 1000n,
        accountId: "a1",
        counterAccountId: null,
        counterAmount: null,
        currencyCode: "UYU",
        counterCurrencyCode: null
      })
    ).toEqual([{ accountId: "a1", delta: -1000n }]);
  });

  it("income sube el saldo de la cuenta", () => {
    expect(
      computeTransactionEffects({
        kind: "income",
        amount: 1000n,
        accountId: "a1",
        counterAccountId: null,
        counterAmount: null,
        currencyCode: "UYU",
        counterCurrencyCode: null
      })
    ).toEqual([{ accountId: "a1", delta: 1000n }]);
  });

  it("transfer misma moneda: baja origen, sube destino por el mismo monto", () => {
    expect(
      computeTransactionEffects({
        kind: "transfer",
        amount: 500n,
        accountId: "a1",
        counterAccountId: "a2",
        counterAmount: null,
        currencyCode: "UYU",
        counterCurrencyCode: null
      })
    ).toEqual([
      { accountId: "a1", delta: -500n },
      { accountId: "a2", delta: 500n },
    ]);
  });

  it("transfer entre monedas: el destino usa counterAmount, no amount", () => {
    expect(
      computeTransactionEffects({
        kind: "transfer",
        amount: 1000n, // sale en UYU
        accountId: "a1",
        counterAccountId: "a2",
        counterAmount: 25n, // entra en USD,
        currencyCode: "UYU",
        counterCurrencyCode: null
      })
    ).toEqual([
      { accountId: "a1", delta: -1000n },
      { accountId: "a2", delta: 25n },
    ]);
  });

  it("transfer entre monedas SIN cotización (counterAmount null): el destino suma 0, nunca amount (#020)", () => {
    expect(
      computeTransactionEffects({
        kind: "transfer",
        amount: 700n, // UYU 7,00 que salen
        currencyCode: "UYU",
        accountId: "a1",
        counterAccountId: "a2",
        counterAmount: null,
        counterCurrencyCode: "USD",
      })
    ).toEqual([
      { accountId: "a1", delta: -700n },
      { accountId: "a2", delta: 0n },
    ]);
  });

  it("transfer misma moneda con monedas declaradas y counterAmount null: sigue 1:1", () => {
    expect(
      computeTransactionEffects({
        kind: "transfer",
        amount: 700n,
        currencyCode: "UYU",
        accountId: "a1",
        counterAccountId: "a2",
        counterAmount: null,
        counterCurrencyCode: "UYU",
      })
    ).toEqual([
      { accountId: "a1", delta: -700n },
      { accountId: "a2", delta: 700n },
    ]);
  });

  it("transfer entre monedas CON cotización: el destino usa counterAmount", () => {
    expect(
      computeTransactionEffects({
        kind: "transfer",
        amount: 40_000n,
        currencyCode: "UYU",
        accountId: "a1",
        counterAccountId: "a2",
        counterAmount: 1_000n,
        counterCurrencyCode: "USD",
      })
    ).toEqual([
      { accountId: "a1", delta: -40_000n },
      { accountId: "a2", delta: 1_000n },
    ]);
  });

  it("transfer sin counterAccountId es un error de datos", () => {
    expect(() =>
      computeTransactionEffects({
        kind: "transfer",
        amount: 500n,
        accountId: "a1",
        counterAccountId: null,
        counterAmount: null,
        currencyCode: "UYU",
        counterCurrencyCode: null
      })
    ).toThrow();
  });

  it("adjustment aplica el delta tal cual, puede ser negativo", () => {
    expect(
      computeTransactionEffects({
        kind: "adjustment",
        amount: -300n,
        accountId: "a1",
        counterAccountId: null,
        counterAmount: null,
        currencyCode: "UYU",
        counterCurrencyCode: null
      })
    ).toEqual([{ accountId: "a1", delta: -300n }]);
  });

  it("investing aplica el delta tal cual — negativo en una compra, positivo en una venta", () => {
    expect(
      computeTransactionEffects({
        kind: "investing",
        amount: -50000n, // compra
        accountId: "a1",
        counterAccountId: null,
        counterAmount: null,
        currencyCode: "UYU",
        counterCurrencyCode: null
      })
    ).toEqual([{ accountId: "a1", delta: -50000n }]);

    expect(
      computeTransactionEffects({
        kind: "investing",
        amount: 20000n, // venta
        accountId: "a1",
        counterAccountId: null,
        counterAmount: null,
        currencyCode: "UYU",
        counterCurrencyCode: null
      })
    ).toEqual([{ accountId: "a1", delta: 20000n }]);
  });
});

describe("reverseEffects", () => {
  it("invierte el signo de cada delta", () => {
    expect(reverseEffects([{ accountId: "a1", delta: 500n }])).toEqual([
      { accountId: "a1", delta: -500n },
    ]);
  });
});

describe("mergeEffectsByAccount", () => {
  it("suma deltas repetidos de la misma cuenta en un solo write", () => {
    const merged = mergeEffectsByAccount([
      { accountId: "a1", delta: -500n },
      { accountId: "a2", delta: 500n },
      { accountId: "a1", delta: -100n },
    ]);
    expect(merged.get("a1")).toBe(-600n);
    expect(merged.get("a2")).toBe(500n);
  });
});

describe("computeTransactionEffects — borrador \"Por revisar\" (#087)", () => {
  it("un borrador no mueve ningún saldo, como recompute_account_balance", () => {
    const base = { amount: 1000n, accountId: "a1", counterAccountId: "a2", counterAmount: null, currencyCode: "UYU", counterCurrencyCode: null };
    expect(computeTransactionEffects({ ...base, kind: "expense", status: "draft" })).toEqual([]);
    expect(computeTransactionEffects({ ...base, kind: "transfer", status: "draft" })).toEqual([]);
  });

  it("cleared, pending, scheduled y void siguen como antes", () => {
    const base = { kind: "expense" as const, amount: 1000n, accountId: "a1", counterAccountId: null, counterAmount: null, currencyCode: "UYU", counterCurrencyCode: null };
    for (const status of ["cleared", "pending", "scheduled", "void"] as const) {
      expect(computeTransactionEffects({ ...base, status })).toEqual([{ accountId: "a1", delta: -1000n }]);
    }
  });
});
