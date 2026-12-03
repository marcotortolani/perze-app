// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useFormatPreferencesStore } from "@/stores/format-preferences-store";
import { money } from "./money";
import { formatAmount, formatAmountCompact, formatNumber } from "./format";

/**
 * REC-07 / #047 — sin `locale` explícito, los formateadores tienen que usar
 * el idioma real de la UI (`<html lang>`), igual que `<Amount>`. Antes
 * caían a "es-UY" y, con el ajuste "Según el idioma" y la UI en inglés,
 * daban coma mientras `<Amount>` daba punto.
 */
describe("formateadores sin locale explícito siguen el idioma de la UI", () => {
  beforeEach(() => {
    useFormatPreferencesStore.setState({ decimalSeparator: "locale" });
  });
  afterEach(() => {
    document.documentElement.lang = "";
    useFormatPreferencesStore.setState({ decimalSeparator: "locale" });
  });

  it("UI en inglés + ajuste 'locale': punto decimal", () => {
    document.documentElement.lang = "en";
    expect(formatAmount(money(125050n, "USD"), { showSign: false })).toBe("US$ 1,250.50");
    expect(formatAmountCompact(money(1_250_000_00n, "UYU"), { showSign: false })).toBe("$U 1.2 M");
    expect(formatNumber(1234.5, 2)).toBe("1,234.50");
  });

  it("UI en español + ajuste 'locale': coma decimal", () => {
    document.documentElement.lang = "es";
    expect(formatAmount(money(125050n, "USD"), { showSign: false })).toBe("US$ 1.250,50");
  });

  it("UI en inglés + ajuste 'coma': coma decimal", () => {
    document.documentElement.lang = "en";
    useFormatPreferencesStore.setState({ decimalSeparator: "comma" });
    expect(formatAmount(money(125050n, "USD"), { showSign: false })).toBe("US$ 1.250,50");
    expect(formatAmountCompact(money(1_250_000_00n, "UYU"), { showSign: false })).toBe("$U 1,2 M");
    expect(formatNumber(1234.5, 2)).toBe("1.234,50");
  });

  it("un locale explícito sigue mandando sobre <html lang>", () => {
    document.documentElement.lang = "en";
    expect(formatAmount(money(125050n, "USD"), { locale: "es-UY", showSign: false })).toBe("US$ 1.250,50");
  });
});
