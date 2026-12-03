import { describe, expect, it } from "vitest";
import { checkLiabilityPayment } from "./pay-liability";

const tax = { currencyCode: "UYU", currentBalance: -1_540_000n };
const savings = { kind: "savings" as const, currencyCode: "UYU", currentBalance: 14_000_000n };

describe("checkLiabilityPayment", () => {
  it("accepts the full balance and a partial payment", () => {
    expect(checkLiabilityPayment({ liabilityAccount: tax, source: savings, amount: 1_540_000n, rate: null })).toBeNull();
    expect(checkLiabilityPayment({ liabilityAccount: tax, source: savings, amount: 1_000_000n, rate: null })).toBeNull();
  });

  it("rejects an amount above the balance and says the cap", () => {
    expect(checkLiabilityPayment({ liabilityAccount: tax, source: savings, amount: 1_540_001n, rate: null })).toEqual({ kind: "exceeds", owed: 1_540_000n });
  });

  it("treats a payable already at 0 or in credit as owing nothing", () => {
    expect(checkLiabilityPayment({ liabilityAccount: { ...tax, currentBalance: 200_000n }, source: savings, amount: 1n, rate: null })).toEqual({ kind: "exceeds", owed: 0n });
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
