import { describe, expect, it } from "vitest";
import type { TransactionRow } from "@/lib/db/schema";
import { computeTransactionEffects } from "@/lib/repos/balance-effects";
import { cycleExpenseTotal } from "@/lib/analytics/card-cycle";
import { classifyConsumption } from "@/lib/analytics/cash-flow";
import { buildAdjustmentPatch, buildAdjustmentUndoPatch, canConvertToAdjustment, canMarkAsPayment } from "./convert-to-adjustment";

const NOTE = "Ajuste por conciliación";

function makeTx(overrides: Partial<TransactionRow> = {}): TransactionRow {
  return {
    id: "tx-1",
    householdId: "h-1",
    createdBy: "u-1",
    kind: "expense",
    occurredAt: "2026-11-10T12:00:00.000Z",
    accountId: "acc-1",
    counterAccountId: null,
    amount: 10_000n,
    currencyCode: "UYU",
    originalAmount: 250n,
    originalCurrency: "USD",
    originalRate: 40_000_000_000_000n,
    fxRate: 25_000_000_000n,
    fxSource: "api",
    fxProvider: "test",
    fxQuoteKind: null,
    fxResolvedAt: "2026-11-10T12:00:00.000Z",
    amountBase: 250n,
    counterAmount: null,
    counterCurrencyCode: null,
    counterFxRate: null,
    categoryId: "cat-1",
    payeeId: "payee-1",
    note: "Pago del resumen",
    attachments: [],
    location: null,
    tradeId: null,
    status: "cleared",
    visibility: "shared",
    recurringId: null,
    recurringOccurrenceDate: null,
    installmentGroupId: null,
    installmentNumber: null,
    installmentTotal: null,
    createdAt: "2026-11-10T12:00:00.000Z",
    updatedAt: "2026-11-10T12:00:00.000Z",
    deletedAt: null,
    clientRev: 1,
    source: "manual",
    syncState: "ok",
    syncError: null,
    ...overrides,
  } as TransactionRow;
}

function applyPatch(tx: TransactionRow, patch: Partial<TransactionRow>): TransactionRow {
  return { ...tx, ...patch };
}

describe("buildAdjustmentPatch", () => {
  it("un gasto pasa a ajuste negativo, sin recalcular amountBase ni tocar el rate", () => {
    const tx = makeTx();
    const patch = buildAdjustmentPatch(tx, NOTE);
    expect(patch.kind).toBe("adjustment");
    expect(patch.amount).toBe(-10_000n);
    expect(patch.amountBase).toBe(-250n);
    expect("fxRate" in patch).toBe(false);
    expect("fxSource" in patch).toBe(false);
    expect(patch.categoryId).toBeNull();
    expect(patch.payeeId).toBeNull();
    expect([patch.originalAmount, patch.originalCurrency, patch.originalRate]).toEqual([null, null, null]);
    expect(patch.note).toBe(`Pago del resumen · ${NOTE}`);
  });

  it("un ingreso pasa a ajuste positivo", () => {
    const patch = buildAdjustmentPatch(makeTx({ kind: "income" }), NOTE);
    expect(patch.amount).toBe(10_000n);
    expect(patch.amountBase).toBe(250n);
  });

  it("sin nota del usuario, la nota es solo la de ajuste", () => {
    expect(buildAdjustmentPatch(makeTx({ note: null }), NOTE).note).toBe(NOTE);
  });

  it("pending sigue pending: amountBase queda null", () => {
    const tx = makeTx({ fxRate: null, fxSource: "pending", amountBase: null });
    const patch = buildAdjustmentPatch(tx, NOTE);
    expect(patch.amountBase).toBeNull();
    const converted = applyPatch(tx, patch);
    expect(converted.fxSource).toBe("pending");
    expect(converted.fxRate).toBeNull();
  });

  it("el saldo de la cuenta no cambia", () => {
    for (const kind of ["expense", "income"] as const) {
      const tx = makeTx({ kind });
      const after = applyPatch(tx, buildAdjustmentPatch(tx, NOTE));
      expect(computeTransactionEffects(after)).toEqual(computeTransactionEffects(tx));
    }
  });

  it("en tarjeta, el total del ciclo no cambia", () => {
    const expense = makeTx();
    const income = makeTx({ id: "tx-2", kind: "income", amount: 3_000n });
    const before = [expense, income];
    const after = before.map((tx) => applyPatch(tx, buildAdjustmentPatch(tx, NOTE)));
    const range = ["2026-11-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"] as const;
    expect(cycleExpenseTotal(after, ...range)).toBe(cycleExpenseTotal(before, ...range));
  });

  it("deja de ser consumo: classifyConsumption pasa a structural", () => {
    const tx = makeTx();
    expect(classifyConsumption(tx).bucket).toBe("outflow");
    expect(classifyConsumption(applyPatch(tx, buildAdjustmentPatch(tx, NOTE))).bucket).toBe("structural");
  });

  it("el patch inverso restaura el movimiento original", () => {
    const tx = makeTx();
    const undo = buildAdjustmentUndoPatch(tx);
    const converted = applyPatch(tx, buildAdjustmentPatch(tx, NOTE));
    expect(applyPatch(converted, undo)).toEqual(tx);
  });
});

describe("canConvertToAdjustment", () => {
  it("gasto e ingreso simples son elegibles", () => {
    expect(canConvertToAdjustment(makeTx(), false)).toBe(true);
    expect(canConvertToAdjustment(makeTx({ kind: "income" }), false)).toBe(true);
  });

  it.each([
    ["transferencia", makeTx({ kind: "transfer", counterAccountId: "acc-2" }), false],
    ["ajuste", makeTx({ kind: "adjustment" }), false],
    ["investing", makeTx({ kind: "investing" }), false],
    ["con tradeId", makeTx({ tradeId: "trade-1" }), false],
    ["con recurringId", makeTx({ recurringId: "rec-1" }), false],
    ["cuota de una compra en cuotas", makeTx({ installmentGroupId: "grp-1" }), false],
    ["con splits o shares", makeTx(), true],
    ["borrado", makeTx({ deletedAt: "2026-11-11T00:00:00.000Z" }), false],
    ["captura sin cotización (amount placeholder)", makeTx({ amount: 0n, originalRate: null }), false],
  ] as const)("no se ofrece: %s", (_label, tx, hasChildren) => {
    expect(canConvertToAdjustment(tx, hasChildren)).toBe(false);
  });
});

describe("canMarkAsPayment", () => {
  const card = { id: "card", kind: "credit_card", archivedAt: null } as const;
  const cash = { id: "acc-1", kind: "cash", archivedAt: null } as const;

  it("un gasto con una tarjeta disponible se ofrece", () => {
    expect(canMarkAsPayment(makeTx(), [cash, card])).toBe(true);
  });

  it("no se ofrece sin cuentas pasivas activas", () => {
    expect(canMarkAsPayment(makeTx(), [cash])).toBe(false);
    expect(canMarkAsPayment(makeTx(), [cash, { ...card, archivedAt: "2026-01-01T00:00:00.000Z" }])).toBe(false);
  });

  it("una payable no cuenta como destino de un pago", () => {
    expect(canMarkAsPayment(makeTx(), [cash, { id: "pay", kind: "payable", archivedAt: null }])).toBe(false);
  });

  it("la única pasiva no puede ser la cuenta de origen", () => {
    expect(canMarkAsPayment(makeTx({ accountId: "card" }), [card])).toBe(false);
  });

  it("solo gastos sin trade", () => {
    expect(canMarkAsPayment(makeTx({ kind: "income" }), [cash, card])).toBe(false);
    expect(canMarkAsPayment(makeTx({ tradeId: "t" }), [cash, card])).toBe(false);
  });
});
