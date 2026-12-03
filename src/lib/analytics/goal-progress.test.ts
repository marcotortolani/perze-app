import { describe, expect, it } from "vitest";
import { parseRate, rateFromInteger } from "@/lib/fx/rate";
import { money } from "@/lib/money/money";
import { computeGoalProgress, fxPairKey, goalFxPair } from "./goal-progress";

describe("computeGoalProgress (TEC-10 / UX-04)", () => {
  it("USD→UYU: convierte el saldo a la moneda de la meta", () => {
    const result = computeGoalProgress({
      goal: { targetAmount: 10_000_000n, currencyCode: "UYU" },
      account: { currencyCode: "USD", currentBalance: 200_000n },
      rate: rateFromInteger(40),
    });
    expect(result).toEqual({
      status: "ok",
      saved: money(8_000_000n, "UYU"),
      native: money(200_000n, "USD"),
      progress: 0.8,
      remaining: 2_000_000n,
      monthlyRate: null,
    });
  });

  it("misma moneda: no usa el rate aunque venga y native es null", () => {
    const result = computeGoalProgress({
      goal: { targetAmount: 10_000n, currencyCode: "UYU" },
      account: { currencyCode: "UYU", currentBalance: 2_500n },
      rate: rateFromInteger(99),
    });
    expect(result).toMatchObject({ status: "ok", saved: money(2_500n, "UYU"), native: null, progress: 0.25, remaining: 7_500n });
  });

  it("moneda distinta sin rate: needs-fx con el saldo nativo, nunca rate 1", () => {
    for (const rate of [null, undefined]) {
      const result = computeGoalProgress({
        goal: { targetAmount: 10_000_000n, currencyCode: "UYU" },
        account: { currencyCode: "USD", currentBalance: 200_000n },
        rate,
      });
      expect(result).toEqual({ status: "needs-fx", native: money(200_000n, "USD"), from: "USD", to: "UYU" });
    }
  });

  it("BTC con 8 decimales: 0,05 BTC a 4.000.000 UYU/BTC son UYU 200.000 exactos", () => {
    const result = computeGoalProgress({
      goal: { targetAmount: 40_000_000n, currencyCode: "UYU" },
      account: { currencyCode: "BTC", currentBalance: 5_000_000n },
      rate: rateFromInteger(4_000_000),
    });
    expect(result).toMatchObject({ status: "ok", saved: money(20_000_000n, "UYU"), progress: 0.5 });
  });

  it("JPY (0 decimales): 10.000 JPY a 0,27 UYU/JPY son UYU 2.700", () => {
    const result = computeGoalProgress({
      goal: { targetAmount: 540_000n, currencyCode: "UYU" },
      account: { currencyCode: "JPY", currentBalance: 10_000n },
      rate: parseRate("0.27"),
    });
    expect(result).toMatchObject({ status: "ok", saved: money(270_000n, "UYU"), progress: 0.5 });
  });

  it("saldo negativo: progreso 0, nunca negativo", () => {
    const result = computeGoalProgress({
      goal: { targetAmount: 10_000n, currencyCode: "UYU" },
      account: { currencyCode: "UYU", currentBalance: -500n },
      rate: undefined,
    });
    expect(result).toMatchObject({ status: "ok", progress: 0 });
  });

  it("meta superada: progreso limitado a 1 y remaining negativo", () => {
    const result = computeGoalProgress({
      goal: { targetAmount: 1_000n, currencyCode: "UYU" },
      account: { currencyCode: "UYU", currentBalance: 3_000n },
      rate: undefined,
    });
    expect(result).toMatchObject({ status: "ok", progress: 1, remaining: -2_000n });
  });

  it("ritmo mensual en la moneda de la cuenta se convierte con la misma tasa", () => {
    const result = computeGoalProgress({
      goal: { targetAmount: 10_000_000n, currencyCode: "UYU" },
      account: { currencyCode: "USD", currentBalance: 200_000n },
      rate: rateFromInteger(40),
      monthlyRateNative: 10_000n,
    });
    expect(result).toMatchObject({ status: "ok", monthlyRate: 400_000n });
  });

  it("misma moneda: el ritmo pasa tal cual", () => {
    const result = computeGoalProgress({
      goal: { targetAmount: 10_000n, currencyCode: "UYU" },
      account: { currencyCode: "UYU", currentBalance: 0n },
      rate: undefined,
      monthlyRateNative: 123n,
    });
    expect(result).toMatchObject({ status: "ok", monthlyRate: 123n });
  });

  it("sin cuenta vinculada", () => {
    expect(computeGoalProgress({ goal: { targetAmount: 10n, currencyCode: "UYU" }, account: undefined, rate: undefined })).toEqual({ status: "no-account" });
  });

  it("target 0: progreso 0, sin dividir por cero", () => {
    const result = computeGoalProgress({
      goal: { targetAmount: 0n, currencyCode: "UYU" },
      account: { currencyCode: "UYU", currentBalance: 100n },
      rate: undefined,
    });
    expect(result).toMatchObject({ status: "ok", progress: 0 });
  });
});

describe("goalFxPair", () => {
  it("devuelve el par solo si las monedas difieren", () => {
    expect(goalFxPair({ currencyCode: "UYU" }, { currencyCode: "USD" })).toEqual({ from: "USD", to: "UYU" });
    expect(goalFxPair({ currencyCode: "UYU" }, { currencyCode: "UYU" })).toBeNull();
    expect(goalFxPair({ currencyCode: "UYU" }, undefined)).toBeNull();
  });
  it("fxPairKey", () => expect(fxPairKey("USD", "UYU")).toBe("USD>UYU"));
});
