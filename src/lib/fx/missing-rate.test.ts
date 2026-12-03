import { describe, expect, it } from "vitest";
import { countMissingRate, hasMissingCaptureRate, isMissingRate, type MissingRateInput } from "./missing-rate";

const ok: MissingRateInput = {
  kind: "expense",
  amountBase: 45_000n,
  fxRate: 1_000_000_000_000n,
  originalAmount: null,
  originalCurrency: null,
  originalRate: null,
};
const captured: MissingRateInput = { ...ok, amountBase: 0n, originalAmount: 18_000n, originalCurrency: "ARS" };

describe("isMissingRate", () => {
  it("movimiento resuelto: no", () => expect(isMissingRate(ok)).toBe(false));
  it("captura sin tasa (amount 0, original_*): sí", () => expect(isMissingRate(captured)).toBe(true));
  it("captura con tasa de captura: no", () => expect(isMissingRate({ ...captured, originalRate: 1n, amountBase: 400n })).toBe(false));
  it("fxRate null: sí", () => expect(isMissingRate({ ...ok, fxRate: null })).toBe(true));
  it("amountBase null: sí", () => expect(isMissingRate({ ...ok, amountBase: null })).toBe(true));
  it("campos opcionales ausentes: solo mira amountBase", () => {
    expect(isMissingRate({ kind: "income", amountBase: 5n })).toBe(false);
    expect(isMissingRate({ kind: "income", amountBase: null })).toBe(true);
  });
  it("transferencias y ajustes nunca", () => {
    expect(isMissingRate({ ...captured, kind: "transfer", fxRate: null, amountBase: null })).toBe(false);
    expect(isMissingRate({ ...captured, kind: "adjustment" })).toBe(false);
  });
});

describe("hasMissingCaptureRate", () => {
  it("exige original presente y tasa de captura null", () => {
    expect(hasMissingCaptureRate(captured)).toBe(true);
    expect(hasMissingCaptureRate(ok)).toBe(false);
  });
});

describe("countMissingRate (conteo del Home y de la lista)", () => {
  it("dos gastos sin cotización (uno por fxRate null, otro por captura) cuentan 2; transferencia no", () => {
    const txs = [{ ...ok, fxRate: null, amountBase: null }, captured, ok, { ...ok, kind: "transfer" as const, fxRate: null, amountBase: null }];
    expect(countMissingRate(txs)).toBe(2);
  });
});
