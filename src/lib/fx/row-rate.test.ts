import { describe, expect, it } from "vitest";
import { money } from "@/lib/money/money";
import { formatAmount } from "@/lib/money/format";
import { accountTransactionRowRate, dayNetSummary, rowRateDisplay, transactionRowRate, type RowRateInput } from "./row-rate";

const base = {
  kind: "expense" as const,
  originalAmount: null,
  originalCurrency: null,
  originalRate: null,
  fxRate: 1_000_000_000_000n,
  amountBase: 45_000n,
};

describe("rowRateDisplay", () => {
  it("gasto en ARS sin cotización: muestra el monto original, no $U 0", () => {
    const tx = { ...base, originalAmount: 18_000n, originalCurrency: "ARS", originalRate: null, fxRate: null, amountBase: null };
    const out = rowRateDisplay(tx, money(0n, "UYU"));
    expect(out.noRate).toBe(true);
    expect(out.value.currency).toBe("ARS");
    expect(out.value.amount).toBe(-18_000n);
    expect(formatAmount(out.value, { showSign: true })).toMatch(/180/);
  });

  it("ingreso sin cotización conserva el signo positivo", () => {
    const tx = { ...base, kind: "income" as const, originalAmount: 18_000n, originalCurrency: "ARS", fxRate: null, amountBase: null };
    expect(rowRateDisplay(tx, money(0n, "UYU")).value.amount).toBe(18_000n);
  });

  it("sin cotización a moneda base (monto de cuenta real): marca pero no cambia el valor", () => {
    const value = money(-5_000n, "USD");
    const out = rowRateDisplay({ ...base, fxRate: null, amountBase: null }, value);
    expect(out).toEqual({ value, noRate: true });
  });

  it("con cotización: no marca y deja el valor intacto", () => {
    const value = money(-45_000n, "UYU");
    expect(rowRateDisplay(base, value)).toEqual({ value, noRate: false });
  });

  it("transferencias y ajustes nunca se marcan (no son needs_fx)", () => {
    const value = money(-45_000n, "UYU");
    expect(rowRateDisplay({ ...base, kind: "transfer", fxRate: null, amountBase: null }, value).noRate).toBe(false);
    expect(rowRateDisplay({ ...base, kind: "adjustment", fxRate: null, amountBase: null }, value).noRate).toBe(false);
  });

  it("transactionRowRate firma el gasto con el monto de la cuenta cuando hay cotización", () => {
    const out = transactionRowRate({ ...base, amount: 45_000n, currencyCode: "UYU" });
    expect(out).toEqual({ value: money(-45_000n, "UYU"), noRate: false });
  });
});

describe("dayNetSummary", () => {
  const tx = (over: Partial<RowRateInput>): RowRateInput => ({ ...base, ...over });

  it("día con solo movimientos sin cotización: neto nulo (no es un 0 real)", () => {
    const out = dayNetSummary([tx({ fxRate: null, amountBase: null }), tx({ kind: "income", fxRate: null, amountBase: null })]);
    expect(out).toEqual({ total: 0n, onlyExcluded: true });
  });

  it("día mixto: el neto cuenta los incluidos", () => {
    const out = dayNetSummary([tx({ amountBase: 45_000n }), tx({ fxRate: null, amountBase: null })]);
    expect(out).toEqual({ total: -45_000n, onlyExcluded: false });
  });

  it("día sin excluidos: igual que antes", () => {
    expect(dayNetSummary([tx({ kind: "income", amountBase: 1_000n })])).toEqual({ total: 1_000n, onlyExcluded: false });
  });
});

describe("dayNetSummary con captura sin tasa (#053)", () => {
  it("gasto ARS capturado en cuenta UYU (amount 0): queda excluido, no suma +0", () => {
    const captured: RowRateInput = { ...base, originalAmount: 18_000n, originalCurrency: "ARS", originalRate: null, amountBase: 0n };
    expect(dayNetSummary([captured])).toEqual({ total: 0n, onlyExcluded: true });
  });
});

describe("rowRateDisplay usa el predicado compartido (#053)", () => {
  it("captura sin tasa con amountBase 0n: marca y muestra el original", () => {
    const tx = { ...base, originalAmount: 18_000n, originalCurrency: "ARS", originalRate: null, amountBase: 0n };
    const out = rowRateDisplay(tx, money(0n, "UYU"));
    expect(out.noRate).toBe(true);
    expect(out.value).toEqual(money(-18_000n, "ARS"));
  });
});

describe("accountTransactionRowRate", () => {
  const transfer = { ...base, kind: "transfer" as const, amount: 80_000_000n, currencyCode: "ARS", accountId: "origen", amountBase: 2_500_000n };

  it("transferencia (o pago de tarjeta) desde esta cuenta: negativa", () => {
    const out = accountTransactionRowRate(transfer, "origen");
    expect(out.value.amount).toBe(-80_000_000n);
    expect(out.value.currency).toBe("ARS");
  });

  it("la misma transferencia sin contexto de cuenta (lista general) no cambia", () => {
    expect(accountTransactionRowRate(transfer, "otra").value.amount).toBe(80_000_000n);
    expect(transactionRowRate(transfer).value.amount).toBe(80_000_000n);
  });

  it("gasto e ingreso conservan su signo", () => {
    const expense = { ...base, amount: 1_000n, currencyCode: "ARS", accountId: "origen" };
    expect(accountTransactionRowRate(expense, "origen").value.amount).toBe(-1_000n);
    expect(accountTransactionRowRate({ ...expense, kind: "income" as const }, "origen").value.amount).toBe(1_000n);
  });
});
