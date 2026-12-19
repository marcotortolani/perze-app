import { describe, expect, it } from "vitest";
import { normalizeWalletAmount } from "./normalize-wallet-amount";

describe("normalizeWalletAmount", () => {
  it.each([
    ["$1.234,56", "1234.56"],
    ["US$12.50", "12.50"],
    ["12,5 €", "12.5"],
    ["R$ 1.000", "1000"],
    ["1,234.56", "1234.56"],
    ["$ 3.400", "3400"],
    ["12\u00a0€", "12"],
    ["1.234.567", "1234567"],
    ["1,234,567", "1234567"],
    ["1.234.567,89", "1234567.89"],
    ["12,50", "12.50"],
    ["12.5", "12.5"],
    ["0.500", "0.500"],
    ["0,05", "0.05"],
    [",5", "0.5"],
    ["100", "100"],
    ["12345678901234567890.12", "12345678901234567890.12"],
  ])("%s → %s", (raw, expected) => {
    expect(normalizeWalletAmount(raw)).toBe(expected);
  });

  it.each(["-", "", "abc", "$0", "0,00", "0.000", "-5", "$-12,00"])("%j → null", (raw) => {
    expect(normalizeWalletAmount(raw)).toBeNull();
  });

  it.each([
    "\u221212,50", // menos unicode
    "-12",
    "(12.50)",
    "12,3,4", // agrupación inconsistente
    "1.23.456",
    "1,2345,678",
    "1e3",
    "12..34",
    "12.,34",
    "1,234.5.6",
    "12a34",
    "1 234",
    "12,",
    "12 € 3",
    "+12",
  ])("malformado %j → null", (raw) => {
    expect(normalizeWalletAmount(raw)).toBeNull();
  });

  it.each([
    ["EUR 12,50", "12.50"],
    ["12,50 EUR", "12.50"],
    ["\u00a0$\u00a012.50\u00a0", "12.50"],
  ])("ruido solo en los bordes %j → %s", (raw, expected) => {
    expect(normalizeWalletAmount(raw)).toBe(expected);
  });
});
