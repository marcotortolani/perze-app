import { describe, expect, it } from "vitest";
import { defaultPaymentSourceId } from "./default-payment-source";

type Leg = Parameters<typeof defaultPaymentSourceId>[1][number];

function leg(overrides: Partial<Leg>): Leg {
  return { kind: "transfer", accountId: "tax", counterAccountId: "bank-a", invoiceId: "inv-1", occurredAt: "2026-11-02T12:00:00.000Z", createdAt: "2026-11-02T12:00:00.000Z", deletedAt: null, ...overrides };
}
const sources = [{ id: "bank-a" }, { id: "bank-b" }];

describe("defaultPaymentSourceId", () => {
  it("is the collection account of the last collection", () => {
    const legs = [leg({ counterAccountId: "bank-a", occurredAt: "2026-11-02T12:00:00.000Z" }), leg({ counterAccountId: "bank-b", occurredAt: "2026-11-25T12:00:00.000Z" })];
    expect(defaultPaymentSourceId("tax", legs, sources)).toBe("bank-b");
  });

  it("breaks a same-instant tie by creation time (two legs of one collection)", () => {
    const legs = [leg({ counterAccountId: "bank-a", createdAt: "2026-11-02T12:00:01.000Z" }), leg({ counterAccountId: "bank-b", createdAt: "2026-11-02T12:00:00.000Z" })];
    expect(defaultPaymentSourceId("tax", legs, sources)).toBe("bank-a");
  });

  it("ignores undone legs and legs of other liabilities", () => {
    const legs = [
      leg({ counterAccountId: "bank-b", occurredAt: "2026-11-25T12:00:00.000Z", deletedAt: "2026-11-26T12:00:00.000Z" }),
      leg({ counterAccountId: "bank-b", occurredAt: "2026-11-27T12:00:00.000Z", accountId: "partner" }),
      leg({ counterAccountId: "bank-a" }),
    ];
    expect(defaultPaymentSourceId("tax", legs, sources)).toBe("bank-a");
  });

  it("ignores payments (no invoice) and non-transfers", () => {
    const legs = [leg({ counterAccountId: "bank-b", invoiceId: null, occurredAt: "2026-12-01T12:00:00.000Z" }), leg({ kind: "income", counterAccountId: null }), leg({ counterAccountId: "bank-a" })];
    expect(defaultPaymentSourceId("tax", legs, sources)).toBe("bank-a");
  });

  it("falls back to the previous collection account when the latest is not an allowed source (archived, payable)", () => {
    const legs = [leg({ counterAccountId: "bank-a", occurredAt: "2026-11-02T12:00:00.000Z" }), leg({ counterAccountId: "gone", occurredAt: "2026-11-25T12:00:00.000Z" })];
    expect(defaultPaymentSourceId("tax", legs, sources)).toBe("bank-a");
  });

  it("is null when no collection account can be used", () => {
    expect(defaultPaymentSourceId("tax", [leg({ counterAccountId: "gone" })], sources)).toBeNull();
    expect(defaultPaymentSourceId("tax", [], sources)).toBeNull();
  });
});
