import { describe, expect, it } from "vitest";
import type { TransactionRow } from "@/lib/db/schema";
import { defaultMovementsFilters } from "./MovementsFiltersSheet";
import { matchesNonDateFilters } from "./filter-predicate";

function tx(overrides: Partial<TransactionRow>): TransactionRow {
  return { id: "t", kind: "transfer", accountId: "tax", counterAccountId: "bank", invoiceId: null, categoryId: null, recurringId: null, payeeId: null, fxRate: 1n, amountBase: 1n, ...overrides } as TransactionRow;
}
const byAccount = (id: string) => ({ ...defaultMovementsFilters(), accountIds: [id] });
const match = (t: TransactionRow, f: ReturnType<typeof byAccount>) => matchesNonDateFilters(t, f, new Map(), null);

describe("account filter and invoice collection legs (#113)", () => {
  it("the collection account also matches the tax/partner transfers of an invoice", () => {
    expect(match(tx({ invoiceId: "inv" }), byAccount("bank"))).toBe(true);
  });

  it("a plain transfer still matches only by the account it leaves", () => {
    expect(match(tx({}), byAccount("bank"))).toBe(false);
    expect(match(tx({}), byAccount("tax"))).toBe(true);
  });

  it("filtering by the payable account keeps matching its own leg", () => {
    expect(match(tx({ invoiceId: "inv" }), byAccount("tax"))).toBe(true);
  });

  it("an unrelated account matches nothing", () => {
    expect(match(tx({ invoiceId: "inv" }), byAccount("other"))).toBe(false);
  });
});
