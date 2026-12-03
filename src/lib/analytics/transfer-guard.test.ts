import { describe, expect, it } from "vitest";
import { transferBlockedByBalance } from "./transfer-guard";

describe("transferBlockedByBalance", () => {
  it("blocks a liquidity account when the debit exceeds the balance", () => {
    expect(transferBlockedByBalance({ kind: "savings", currentBalance: 5_000n }, 5_001n)).toBe(true);
    expect(transferBlockedByBalance({ kind: "cash", currentBalance: 5_000n }, 5_000n)).toBe(false);
  });
  it("never blocks a liability source (loan, credit card)", () => {
    expect(transferBlockedByBalance({ kind: "loan", currentBalance: -100_000n }, 50_000n)).toBe(false);
    expect(transferBlockedByBalance({ kind: "credit_card", currentBalance: 0n }, 50_000n)).toBe(false);
  });
  it("does not block when the debit is unknown or there is no source", () => {
    expect(transferBlockedByBalance({ kind: "savings", currentBalance: 0n }, null)).toBe(false);
    expect(transferBlockedByBalance(undefined, 10n)).toBe(false);
  });
});
