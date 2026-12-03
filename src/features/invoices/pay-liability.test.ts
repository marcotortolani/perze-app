import { describe, expect, it } from "vitest";
import { checkLiabilityPayment, creditAfterPayment, liabilityCredit, liabilityOwed, shouldShowNoRateNotice } from "./pay-liability";

const tax = { currencyCode: "UYU", currentBalance: -1_540_000n };
const savings = { kind: "savings" as const, currencyCode: "UYU", currentBalance: 14_000_000n };

describe("checkLiabilityPayment", () => {
  it("accepts the full balance and a partial payment", () => {
    expect(checkLiabilityPayment({ liabilityAccount: tax, source: savings, amount: 1_540_000n, rate: null })).toBeNull();
    expect(checkLiabilityPayment({ liabilityAccount: tax, source: savings, amount: 1_000_000n, rate: null })).toBeNull();
  });

  it("accepts an amount above the balance: overpaying is not an error, it is left in credit", () => {
    expect(checkLiabilityPayment({ liabilityAccount: tax, source: savings, amount: 1_540_001n, rate: null })).toBeNull();
    expect(checkLiabilityPayment({ liabilityAccount: { ...tax, currentBalance: 200_000n }, source: savings, amount: 1n, rate: null })).toBeNull();
  });

  it("still blocks an overpayment the source cannot afford", () => {
    const poor = { ...savings, currentBalance: 1_600_000n };
    expect(checkLiabilityPayment({ liabilityAccount: tax, source: poor, amount: 2_000_000n, rate: null })).toEqual({ kind: "insufficient", available: 1_600_000n });
  });

  it("rejects zero", () => {
    expect(checkLiabilityPayment({ liabilityAccount: tax, source: savings, amount: 0n, rate: null })).toEqual({ kind: "zero" });
  });

  it("blocks a liquidity account that would go below 0 and offers what does fit", () => {
    const poor = { ...savings, currentBalance: 900_000n };
    expect(checkLiabilityPayment({ liabilityAccount: tax, source: poor, amount: 1_540_000n, rate: null })).toEqual({ kind: "insufficient", available: 900_000n });
    expect(checkLiabilityPayment({ liabilityAccount: tax, source: { ...savings, currentBalance: 0n }, amount: 100n, rate: null })).toEqual({ kind: "insufficient", available: 0n });
  });

  it("flags a missing rate across currencies instead of assuming 1", () => {
    const usd = { kind: "savings" as const, currencyCode: "USD", currentBalance: 100_000n };
    expect(checkLiabilityPayment({ liabilityAccount: tax, source: usd, amount: 1_000_000n, rate: null })).toEqual({ kind: "noRate" });
  });

  it("converts the offered amount back to the liability currency across currencies, and it always fits", () => {
    const rate = 40_000_000_000_000n; // 1 USD = 40 UYU
    const usd = { kind: "savings" as const, currencyCode: "USD", currentBalance: 10_000n }; // USD 100,00
    const issue = checkLiabilityPayment({ liabilityAccount: tax, source: usd, amount: 1_540_000n, rate });
    expect(issue).toEqual({ kind: "insufficient", available: 400_000n });
    if (issue?.kind === "insufficient") expect(checkLiabilityPayment({ liabilityAccount: tax, source: usd, amount: issue.available, rate })).toBeNull();
  });
});

describe("liability credit helpers", () => {
  it("creditAfterPayment is 0 until the payment passes what is owed, then the surplus", () => {
    expect(creditAfterPayment(tax, 1_000_000n)).toBe(0n);
    expect(creditAfterPayment(tax, 1_540_000n)).toBe(0n);
    expect(creditAfterPayment(tax, 1_540_001n)).toBe(1n);
    expect(creditAfterPayment(tax, 2_000_000n)).toBe(460_000n);
  });

  it("adds to a credit that already exists", () => {
    expect(creditAfterPayment({ currentBalance: 200_000n }, 50_000n)).toBe(250_000n);
  });

  it("owed and credit are never negative and never both set", () => {
    expect([liabilityOwed(tax), liabilityCredit(tax)]).toEqual([1_540_000n, 0n]);
    expect([liabilityOwed({ currentBalance: 300n }), liabilityCredit({ currentBalance: 300n })]).toEqual([0n, 300n]);
    expect([liabilityOwed({ currentBalance: 0n }), liabilityCredit({ currentBalance: 0n })]).toEqual([0n, 0n]);
  });
});

describe("shouldShowNoRateNotice", () => {
  it("hides the notice while the suggested rate is still loading", () => {
    expect(shouldShowNoRateNotice({ kind: "noRate" }, true)).toBe(false);
  });

  it("shows it once loading settled and the rate is still missing", () => {
    expect(shouldShowNoRateNotice({ kind: "noRate" }, false)).toBe(true);
  });

  it("never shows it for other issues or none", () => {
    expect(shouldShowNoRateNotice({ kind: "zero" }, false)).toBe(false);
    expect(shouldShowNoRateNotice(null, false)).toBe(false);
  });
});
