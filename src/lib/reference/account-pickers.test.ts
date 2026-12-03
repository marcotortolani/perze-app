import { describe, expect, it } from "vitest";
import type { AccountRow } from "@/lib/db/schema";
import { debtLinkAccountOptions, goalAccountOptions, importAccountOptions, isDebtLinkableAccount, recurringAccountOptions, recurringFallbackOptions, voiceCurrencyMatches } from "./account-pickers";

function acc(id: string, kind: AccountRow["kind"], extra: Partial<AccountRow> = {}): AccountRow {
  return { id, kind, currencyCode: "UYU", archivedAt: null, ...extra } as AccountRow;
}

const chk = acc("chk", "checking");
const pay = acc("pay", "payable");
const loan = acc("loan", "loan");
const card = acc("card", "credit_card");
const ids = (list: readonly AccountRow[]) => list.map((a) => a.id);

describe("account pickers — payable fuera (C02)", () => {
  it("recurrentes: cuenta y reserva", () => {
    expect(ids(recurringAccountOptions([chk, pay, loan]))).toEqual(["chk", "loan"]);
    expect(ids(recurringFallbackOptions([chk, pay, loan], "chk"))).toEqual(["loan"]);
  });

  it("metas: sin payable ni archivadas", () => {
    expect(ids(goalAccountOptions([chk, pay, acc("old", "cash", { archivedAt: "2026-01-01T00:00:00Z" })]))).toEqual(["chk"]);
  });

  it("import CSV", () => {
    expect(ids(importAccountOptions([chk, pay]))).toEqual(["chk"]);
  });

  it("voz: una payable en esa moneda no cuenta como coincidencia", () => {
    expect(ids(voiceCurrencyMatches([chk, pay, acc("usd", "cash", { currencyCode: "USD" })], "UYU"))).toEqual(["chk"]);
  });

  it("deudas: un préstamo vincula tarjeta o préstamo, no payable ni liquidez", () => {
    expect(ids(debtLinkAccountOptions([chk, pay, loan, card], false))).toEqual(["loan", "card"]);
    expect(isDebtLinkableAccount(pay, false)).toBe(false);
  });

  it("deudas: un plan de cuotas admite cualquier cuenta activa", () => {
    expect(ids(debtLinkAccountOptions([chk, loan, acc("old", "cash", { archivedAt: "2026-01-01T00:00:00Z" })], true))).toEqual(["chk", "loan"]);
  });
});
