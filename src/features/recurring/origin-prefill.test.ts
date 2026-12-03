import { describe, expect, it } from "vitest";
import { evaluateKeypadExpression } from "@/lib/money/keypad";
import { recurringExpressionFromOrigin } from "./origin-prefill";

describe("recurringExpressionFromOrigin", () => {
  it("un gasto de $ 1.500,00 precarga 1500, no 150000", () => {
    expect(recurringExpressionFromOrigin(150_000n, "UYU", "es")).toBe("1500");
  });

  it("conserva los decimales con el separador del locale", () => {
    expect(recurringExpressionFromOrigin(150_050n, "UYU", "es")).toBe("1500,5");
    expect(recurringExpressionFromOrigin(150_050n, "UYU", "en")).toBe("1500.5");
  });

  it("un monto negativo se precarga en positivo", () => {
    expect(recurringExpressionFromOrigin(-150_000n, "UYU", "es")).toBe("1500");
  });

  it("el keypad lo vuelve a leer como el mismo monto (ida y vuelta)", () => {
    expect(evaluateKeypadExpression(recurringExpressionFromOrigin(150_050n, "UYU", "es"), "UYU", "es-UY").amount).toBe(150_050n);
  });

  it("BTC respeta sus 8 decimales", () => {
    expect(recurringExpressionFromOrigin(12_345_678n, "BTC", "en")).toBe("0.12345678");
  });
});
