import { describe, expect, it } from "vitest";
import type { DebtScheduleItem } from "../repos/debts-repo";
import { debtOutstanding, resolveDebtCurrency } from "./debt-outstanding";

const debt = { principal: 120000n, currencyCode: "UYU" };

function item(n: number, principal: bigint, interest: bigint, paid: boolean): DebtScheduleItem {
  return { id: `s${n}`, debtId: "d1", dueDate: "2026-12-01", number: n, principalAmount: principal, interestAmount: interest, paidAt: paid ? "2026-12-02T00:00:00Z" : null, transactionId: null };
}

describe("debtOutstanding", () => {
  it("con cronograma suma solo las cuotas pendientes (capital + interés)", () => {
    const schedule = [item(1, 1000n, 100n, true), item(2, 1000n, 90n, false), item(3, 1000n, 80n, false)];
    expect(debtOutstanding(debt, schedule, null)).toBe(2170n);
  });

  it("con todas las cuotas pagas el pendiente es 0, no el capital", () => {
    expect(debtOutstanding(debt, [item(1, 1000n, 0n, true)], null)).toBe(0n);
  });

  it("sin cronograma y con cuenta pasiva vinculada usa -currentBalance", () => {
    expect(debtOutstanding(debt, [], { kind: "loan", currencyCode: "UYU", currentBalance: -50000n })).toBe(50000n);
    expect(debtOutstanding(debt, [], { kind: "loan", currencyCode: "UYU", currentBalance: 10n })).toBe(0n);
  });

  it("con cuenta de préstamo vinculada manda el saldo de la cuenta, aunque haya cronograma", () => {
    const loan = { kind: "loan" as const, currencyCode: "UYU", currentBalance: -7000n };
    // Cronograma todo pago pero la cuenta todavía debe (se sumó más plata).
    expect(debtOutstanding({ ...debt, kind: "loan" }, [item(1, 1000n, 0n, true)], loan)).toBe(7000n);
    // Un plan de cuotas no usa el saldo de su tarjeta.
    expect(debtOutstanding({ ...debt, kind: "installment_plan" }, [item(1, 1000n, 0n, false)], loan)).toBe(1000n);
  });

  it("con cronograma y una tarjeta vinculada manda el cronograma: el saldo de la tarjeta mezcla otras compras", () => {
    const card = { kind: "credit_card" as const, currencyCode: "UYU", currentBalance: -999999n };
    expect(debtOutstanding({ ...debt, kind: "loan" }, [item(1, 1000n, 0n, false)], card)).toBe(1000n);
  });

  it("sin cronograma ni cuenta cae al capital", () => {
    expect(debtOutstanding(debt, [], null)).toBe(120000n);
    expect(debtOutstanding(debt, [], undefined)).toBe(120000n);
  });

  it("ignora una cuenta que no es pasiva", () => {
    expect(debtOutstanding(debt, [], { kind: "cash", currencyCode: "UYU", currentBalance: -1n })).toBe(120000n);
  });

  it("moneda distinta de base: la deuda en USD se mantiene en USD, sin convertir ni mezclar con la cuenta en otra moneda", () => {
    const usdDebt = { principal: 30000n, currencyCode: "USD" };
    // La cuenta está en UYU: su saldo no es comparable, se usa el capital en USD.
    expect(debtOutstanding(usdDebt, [], { kind: "loan", currencyCode: "UYU", currentBalance: -999999n })).toBe(30000n);
    expect(debtOutstanding(usdDebt, [], { kind: "credit_card", currencyCode: "USD", currentBalance: -12000n })).toBe(12000n);
  });
});

describe("resolveDebtCurrency", () => {
  it("una compra en USD pasada a cuotas guarda USD aunque la base sea UYU", () => {
    expect(resolveDebtCurrency("USD", "UYU", "UYU")).toBe("USD");
  });
  it("sin movimiento de origen usa la moneda de la cuenta, y sin cuenta la base", () => {
    expect(resolveDebtCurrency(undefined, "EUR", "UYU")).toBe("EUR");
    expect(resolveDebtCurrency(undefined, undefined, "UYU")).toBe("UYU");
  });
});
