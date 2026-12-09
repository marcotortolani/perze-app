import { describe, expect, it } from "vitest";
import { decimalsFor, decimalsForNewCurrency } from "./decimals";

describe("decimalsForNewCurrency (#100)", () => {
  it("una moneda conocida usa la tabla, sin importar el tipo elegido", () => {
    expect(decimalsForNewCurrency("USDT", "crypto")).toBe(2);
    expect(decimalsForNewCurrency("usdc", "crypto")).toBe(2);
    expect(decimalsForNewCurrency("BTC", "crypto")).toBe(8);
    expect(decimalsForNewCurrency("KWD", "fiat")).toBe(3);
  });
  it("coincide con decimalsFor para lo conocido: base y app no discrepan", () => {
    for (const code of ["USDT", "BTC", "ETH", "UYU", "PYG"]) {
      expect(decimalsForNewCurrency(code, "crypto")).toBe(decimalsFor(code));
    }
  });
  it("una desconocida cae al default de su tipo", () => {
    expect(decimalsForNewCurrency("SOL", "crypto")).toBe(8);
    expect(decimalsForNewCurrency("XYZ", "fiat")).toBe(2);
  });
});
