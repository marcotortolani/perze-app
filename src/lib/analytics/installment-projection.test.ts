import { describe, expect, it } from "vitest";
import { parseRate as parseRateLiteral, rateFromInteger } from "@/lib/fx/rate";
import { computeInstallmentProjection, convertScheduleForProjection, type InstallmentScheduleInput } from "./installment-projection";
import { fxPairKey } from "./goal-progress";

const now = new Date(2026, 6, 1); // July 2026

describe("computeInstallmentProjection", () => {
  it("sums only pending installments into totalCommitted", () => {
    const schedule: InstallmentScheduleInput[] = [
      { debtId: "d1", dueDate: "2026-06-01", principalAmount: 1000n, interestAmount: 0n, paidAt: "2026-06-01" },
      { debtId: "d1", dueDate: "2026-07-01", principalAmount: 1000n, interestAmount: 100n, paidAt: null },
      { debtId: "d1", dueDate: "2026-08-01", principalAmount: 1000n, interestAmount: 100n, paidAt: null },
    ];
    const result = computeInstallmentProjection(schedule, now, 3);
    expect(result.totalCommitted).toBe(2200n);
  });

  it("groups plans by debt with remaining, monthly amount, and installments left", () => {
    const schedule: InstallmentScheduleInput[] = [
      { debtId: "d1", dueDate: "2026-07-01", principalAmount: 500n, interestAmount: 0n, paidAt: null },
      { debtId: "d1", dueDate: "2026-08-01", principalAmount: 500n, interestAmount: 0n, paidAt: null },
      { debtId: "d2", dueDate: "2026-07-01", principalAmount: 300n, interestAmount: 20n, paidAt: null },
    ];
    const result = computeInstallmentProjection(schedule, now, 2);
    const d1 = result.plans.find((p) => p.debtId === "d1")!;
    expect(d1.remaining).toBe(1000n);
    expect(d1.monthlyAmount).toBe(500n);
    expect(d1.installmentsLeft).toBe(2);
    const d2 = result.plans.find((p) => p.debtId === "d2")!;
    expect(d2.monthlyAmount).toBe(320n);
  });

  it("buckets pending amounts into month bars starting from now", () => {
    const schedule: InstallmentScheduleInput[] = [
      { debtId: "d1", dueDate: "2026-07-15", principalAmount: 100n, interestAmount: 0n, paidAt: null },
      { debtId: "d1", dueDate: "2026-08-15", principalAmount: 200n, interestAmount: 0n, paidAt: null },
      { debtId: "d1", dueDate: "2026-09-15", principalAmount: 300n, interestAmount: 0n, paidAt: null },
    ];
    const result = computeInstallmentProjection(schedule, now, 3);
    expect(result.monthBars).toEqual([
      { month: "2026-07", amount: 100n },
      { month: "2026-08", amount: 200n },
      { month: "2026-09", amount: 300n },
    ]);
  });

  it("finds the last due date across pending installments only", () => {
    const schedule: InstallmentScheduleInput[] = [
      { debtId: "d1", dueDate: "2026-12-01", principalAmount: 100n, interestAmount: 0n, paidAt: "2026-12-01" },
      { debtId: "d1", dueDate: "2026-09-01", principalAmount: 100n, interestAmount: 0n, paidAt: null },
    ];
    expect(computeInstallmentProjection(schedule, now, 1).lastDueDate).toBe("2026-09-01");
  });

  it("returns null lastDueDate and empty plans when nothing is pending", () => {
    const result = computeInstallmentProjection([], now, 3);
    expect(result.lastDueDate).toBeNull();
    expect(result.plans).toEqual([]);
    expect(result.totalCommitted).toBe(0n);
  });
});

describe("convertScheduleForProjection (#051)", () => {
  const item = (debtId: string, principal: bigint, interest = 0n): InstallmentScheduleInput => ({
    debtId,
    dueDate: "2026-07-15",
    principalAmount: principal,
    interestAmount: interest,
    paidAt: null,
  });

  it("tarjeta USD con cuotas en USD: no convierte ni excluye", () => {
    const schedule = [item("d1", 10_000n, 500n)];
    const result = convertScheduleForProjection(schedule, new Map([["d1", "USD"]]), "USD", new Map());
    expect(result.items).toEqual(schedule);
    expect(result.excludedDebtIds).toEqual([]);
  });

  it("cuotas en otra moneda se convierten a la moneda de la tarjeta con la cotización de hoy", () => {
    // UYU 4.000,00 (400000) a 1 UYU = 0,025 USD -> USD 100,00; interés UYU 400,00 -> USD 10,00
    const rates = new Map([[fxPairKey("UYU", "USD"), parseRateLiteral("0.025")]]);
    const result = convertScheduleForProjection([item("d1", 400_000n, 40_000n)], new Map([["d1", "UYU"]]), "USD", rates);
    expect(result.items[0]!.principalAmount).toBe(10_000n);
    expect(result.items[0]!.interestAmount).toBe(1_000n);
    expect(result.excludedDebtIds).toEqual([]);
    const projection = computeInstallmentProjection(result.items, now, 3);
    expect(projection.totalCommitted).toBe(11_000n);
  });

  it("sin cotización: el plan queda fuera de los ítems y en excludedDebtIds, nunca con rate 1", () => {
    const schedule = [item("d1", 400_000n), item("d2", 5_000n)];
    const currencies = new Map([["d1", "UYU"], ["d2", "USD"]]);
    const result = convertScheduleForProjection(schedule, currencies, "USD", new Map([[fxPairKey("UYU", "USD"), null]]));
    expect(result.excludedDebtIds).toEqual(["d1"]);
    expect(result.items).toEqual([schedule[1]]);
  });

  it("par todavía sin respuesta (ausente en el mapa) también se excluye", () => {
    const result = convertScheduleForProjection([item("d1", 100n)], new Map([["d1", "UYU"]]), "USD", new Map());
    expect(result.excludedDebtIds).toEqual(["d1"]);
    expect(result.items).toEqual([]);
  });

  it("misma moneda en el plan y en la tarjeta (UYU): intacto aunque no haya tasas", () => {
    const schedule = [item("d1", 123_456n)];
    const result = convertScheduleForProjection(schedule, new Map([["d1", "UYU"]]), "UYU", new Map());
    expect(result.items).toEqual(schedule);
    expect(result.excludedDebtIds).toEqual([]);
  });

  it("no mezcla: una tasa de otro par no se usa", () => {
    const rates = new Map([[fxPairKey("EUR", "USD"), rateFromInteger(2)]]);
    const result = convertScheduleForProjection([item("d1", 100n)], new Map([["d1", "UYU"]]), "USD", rates);
    expect(result.excludedDebtIds).toEqual(["d1"]);
  });

  it("distinta precisión: JPY (0 decimales) → USD (2) respeta los decimales", () => {
    // JPY 1000 a 0,0067 USD/JPY = USD 6,70 = 670 centavos
    const rates = new Map([[fxPairKey("JPY", "USD"), parseRateLiteral("0.0067")]]);
    const result = convertScheduleForProjection([item("d1", 1_000n)], new Map([["d1", "JPY"]]), "USD", rates);
    expect(result.items[0]!.principalAmount).toBe(670n);
  });

  it("distinta precisión: BTC (8 decimales) → UYU (2)", () => {
    // 1 BTC (100000000) a 2.000.000 UYU/BTC = UYU 2.000.000,00 = 200000000 centavos
    const rates = new Map([[fxPairKey("BTC", "UYU"), rateFromInteger(2_000_000)]]);
    const result = convertScheduleForProjection([item("d1", 100_000_000n)], new Map([["d1", "BTC"]]), "UYU", rates);
    expect(result.items[0]!.principalAmount).toBe(200_000_000n);
  });

  it("redondeo half-even cuando no divide exacto", () => {
    // JPY 10 a 0,0025 = 2,5 centavos -> 2 (half-even; half-up daría 3). JPY 50 -> 12,5 -> 12.
    const rates = new Map([[fxPairKey("JPY", "USD"), parseRateLiteral("0.0025")]]);
    const result = convertScheduleForProjection([item("d1", 10n), item("d1", 50n)], new Map([["d1", "JPY"]]), "USD", rates);
    expect(result.items.map((i) => i.principalAmount)).toEqual([2n, 12n]);
  });

  it("dirección: solo UYU>USD definido; tarjeta UYU con deuda USD queda excluida, y a la inversa convierte", () => {
    const rates = new Map([[fxPairKey("UYU", "USD"), parseRateLiteral("0.025")]]);
    const wrongWay = convertScheduleForProjection([item("d1", 10_000n)], new Map([["d1", "USD"]]), "UYU", rates);
    expect(wrongWay.excludedDebtIds).toEqual(["d1"]);
    expect(wrongWay.items).toEqual([]);

    const rightWay = convertScheduleForProjection([item("d1", 400_000n)], new Map([["d1", "UYU"]]), "USD", rates);
    expect(rightWay.excludedDebtIds).toEqual([]);
    expect(rightWay.items[0]!.principalAmount).toBe(10_000n);
  });

  it("deuda ausente de debtCurrencyById: se excluye, no se asume la moneda de la tarjeta", () => {
    const result = convertScheduleForProjection([item("ghost", 100n)], new Map(), "USD", new Map());
    expect(result.excludedDebtIds).toEqual(["ghost"]);
    expect(result.items).toEqual([]);
  });
});
