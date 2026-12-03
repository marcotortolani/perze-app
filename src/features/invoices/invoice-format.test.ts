import { describe, expect, it } from "vitest";
import { amountToMoneyText, appendMoneyKey, appendPercentKey, bpsToPercentText, moneyTextToAmount, percentTextToBps } from "./invoice-format";

describe("porcentajes", () => {
  it("bps → texto, con el separador pedido y sin ceros de más", () => {
    expect(bpsToPercentText(2200, ",")).toBe("22");
    expect(bpsToPercentText(750, ",")).toBe("7,5");
    expect(bpsToPercentText(750, ".")).toBe("7.5");
    expect(bpsToPercentText(350, ",")).toBe("3,5");
    expect(bpsToPercentText(25, ",")).toBe("0,25");
    expect(bpsToPercentText(0, ",")).toBe("0");
  });

  it("texto → bps, respetando el separador de Ajustes y no confundiéndolo con miles", () => {
    expect(percentTextToBps("22", ",")).toBe(2200);
    expect(percentTextToBps("7,5", ",")).toBe(750);
    // Con el separador "punto" sobre una UI en español, "7.5" es 7,5 % y no 75.
    expect(percentTextToBps("7.5", ".")).toBe(750);
    expect(percentTextToBps("0,125", ",")).toBe(12); // half-even: 12,5 bps → 12
    expect(percentTextToBps("", ",")).toBeNull();
    expect(percentTextToBps(",", ",")).toBeNull();
  });

  it("el keypad acepta un solo separador y dos decimales", () => {
    let text = "";
    for (const k of ["7", ",", "5", ","]) text = appendPercentKey(text, k, ",");
    expect(text).toBe("7,5");
    expect(appendPercentKey("7,55", "5", ",")).toBe("7,55");
    expect(appendPercentKey("", ",", ",")).toBe("0,");
    expect(appendPercentKey("0", "7", ",")).toBe("7");
    expect(appendPercentKey("7,5", "backspace", ",")).toBe("7,");
  });
});

describe("montos", () => {
  it("texto → minor units con los decimales de la moneda", () => {
    expect(moneyTextToAmount("83333", ",", "UYU")?.amount).toBe(8333300n);
    expect(moneyTextToAmount("1234,5", ",", "UYU")?.amount).toBe(123450n);
    expect(moneyTextToAmount("1234.5", ".", "USD")?.amount).toBe(123450n);
    expect(moneyTextToAmount("", ",", "UYU")).toBeNull();
  });

  it("monto → texto, sin separador de miles", () => {
    expect(amountToMoneyText(8333300n, "UYU", ",")).toBe("83333");
    expect(amountToMoneyText(123450n, "UYU", ",")).toBe("1234,5");
    expect(amountToMoneyText(5n, "UYU", ",")).toBe("0,05");
  });

  it("el keypad no pasa de los decimales de la moneda", () => {
    expect(appendMoneyKey("1,23", "4", ",", "UYU")).toBe("1,23");
    expect(appendMoneyKey("1", ",", ",", "JPY")).toBe("1");
    expect(appendMoneyKey("12", "backspace", ",", "UYU")).toBe("1");
  });
});
