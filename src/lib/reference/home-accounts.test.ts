import { describe, expect, it } from "vitest";
import type { AccountRow } from "@/lib/db/schema";
import { splitHomeAccounts } from "@/lib/reference/account-order";

function account(id: string, kind: AccountRow["kind"], sortOrder: number): AccountRow {
  return { id, kind, sortOrder, currencyCode: "UYU", archivedAt: null } as AccountRow;
}

describe("splitHomeAccounts — cuentas payable (C02)", () => {
  const accounts = [account("chk", "checking", 0), account("pay", "payable", 1), account("card", "credit_card", 2), account("cash", "cash", 3)];

  it("el carrusel no incluye payable ni tarjetas", () => {
    expect(splitHomeAccounts(accounts, "UYU").liquidityAccounts.map((a) => a.id)).toEqual(["chk", "cash"]);
  });

  it("las tarjetas siguen en su propia sección y payable no entra en ninguna", () => {
    const { creditCardAccounts } = splitHomeAccounts(accounts, "UYU");
    expect(creditCardAccounts.map((a) => a.id)).toEqual(["card"]);
  });
});
