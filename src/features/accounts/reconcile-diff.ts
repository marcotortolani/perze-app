import { type Money, negate, subtract } from "@/lib/money/money";

export interface ReconcileDiffInput {
  /**
   * Lo que el usuario tipeó, tal como lo dice el banco o la billetera. En una
   * cuenta de liquidez es el saldo; en un pasivo (tarjeta, préstamo) es lo
   * que se debe, en positivo: el banco dice "debés 50.000", nunca "-50.000".
   */
  bankBalance: Money;
  /** `account.currentBalance` — el saldo que la app ya tiene registrado. */
  currentBalance: Money;
  /** El keypad vacío ("") es distinto de "0" tipeado a propósito. */
  expr: string;
  /**
   * Tarjeta de crédito o préstamo (`LIABILITY_ACCOUNT_KINDS`). La app guarda
   * esas deudas en negativo, así que lo tipeado se invierte antes de restar.
   * Sin esto, una tarjeta en -48.000 conciliada contra "50.000" daba un
   * ajuste de +98.000 que daba vuelta la deuda.
   */
  isLiability?: boolean | undefined;
}

export interface ReconcileDiffResult {
  diff: Money;
  /**
   * Solo hay diferencia real si el usuario tipeó algo y ese algo no
   * coincide con lo que la cuenta ya muestra. Antes del fix de
   * `20260811220000_accounts_recompute_on_insert.sql`, `currentBalance`
   * podía estar mintiendo (0 en vez del saldo inicial real), así que esta
   * misma cuenta calculaba una diferencia fantasma contra un piso
   * equivocado y generaba un ajuste duplicado — el bug no estaba en esta
   * resta, estaba en qué valor le llegaba como `currentBalance`.
   */
  hasDiff: boolean;
  /** El saldo real con el signo con que lo guarda la app. */
  targetBalance: Money;
  /**
   * Una cuenta de liquidez nunca queda en negativo (criterio de Marco: saldo
   * mínimo 0). Si lo tipeado la deja abajo de 0, no se confirma.
   */
  negativeLiquidity: boolean;
}

/** Cálculo puro de la diferencia de conciliación — sin DOM, testeable. */
export function computeReconcileDiff({ bankBalance, currentBalance, expr, isLiability = false }: ReconcileDiffInput): ReconcileDiffResult {
  const targetBalance = isLiability ? negate(bankBalance) : bankBalance;
  const diff = subtract(targetBalance, currentBalance);
  const typed = expr.trim() !== "";
  const hasDiff = typed && diff.amount !== 0n;
  const negativeLiquidity = typed && !isLiability && targetBalance.amount < 0n;
  return { diff, hasDiff, targetBalance, negativeLiquidity };
}
