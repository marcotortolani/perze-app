import { describe, expect, it } from "vitest";
import { dayNetSummary, rowRateDisplay, type RowRateInput } from "./row-rate";
import { money } from "@/lib/money/money";

const pendingTransfer: RowRateInput = {
  kind: "transfer",
  originalAmount: null,
  originalCurrency: null,
  originalRate: null,
  fxRate: 1_000_000_000_000n,
  amountBase: 700n,
  currencyCode: "UYU",
  counterAmount: null,
  counterCurrencyCode: "USD",
};

describe("fila de transferencia pendiente de cotización (#020)", () => {
  it("se marca noRate y conserva el valor", () => {
    expect(rowRateDisplay(pendingTransfer, money(-700n, "UYU"))).toEqual({ value: money(-700n, "UYU"), noRate: true });
  });

  it("una transferencia normal no se marca", () => {
    expect(rowRateDisplay({ ...pendingTransfer, counterCurrencyCode: "UYU" }, money(-700n, "UYU")).noRate).toBe(false);
  });

  it("no suma al neto del día; si es lo único del día, queda como excluida", () => {
    expect(dayNetSummary([pendingTransfer])).toEqual({ total: 0n, onlyExcluded: true });
    expect(dayNetSummary([{ ...pendingTransfer, counterCurrencyCode: "UYU" }])).toEqual({ total: 0n, onlyExcluded: false });
  });
});
