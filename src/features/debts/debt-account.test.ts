import { describe, expect, it, vi } from "vitest";

// El helper puro no necesita repos: se cortan las capas que llegan a Supabase.
vi.mock("@/lib/repos/accounts-repo", () => ({ accountsRepo: {} }));
vi.mock("@/features/debts/pay-debt", () => ({ addToDebt: vi.fn() }));

import { buildDebtAccountInput, debtAccountOpeningBalance } from "./debt-account";

describe("debt account", () => {
  it("opens at -owed when no destination account is registered", () => {
    expect(debtAccountOpeningBalance(1_000_000n, false)).toBe(-1_000_000n);
  });
  it("opens at 0 when the transfer to the destination will create the negative balance", () => {
    expect(debtAccountOpeningBalance(1_000_000n, true)).toBe(0n);
  });
  it("creates a loan account in the debt currency, not the base one", () => {
    const input = buildDebtAccountInput({ household: { id: "hh", baseCountry: "UY" }, userId: "u", name: "Préstamo", currencyCode: "USD", interestRate: 12.5, termMonths: null, openingBalance: -5_000n });
    expect(input.kind).toBe("loan");
    expect(input.currencyCode).toBe("USD");
    expect(input.openingBalance).toBe(-5_000n);
    expect(input.interestRate).toBe("12.5");
  });
});
