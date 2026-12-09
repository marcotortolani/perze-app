import { money, type Money } from "@/lib/money/money";
import { classifyCashFlow } from "@/lib/analytics/cash-flow";
import { hasMissingCaptureRate, isMissingRate } from "@/lib/fx/missing-rate";
import type { TransactionRow } from "@/lib/db/schema";

export type RowRateInput = Pick<
  TransactionRow,
  "kind" | "originalAmount" | "originalCurrency" | "originalRate" | "fxRate" | "amountBase"
> &
  Partial<Pick<TransactionRow, "currencyCode" | "counterAmount" | "counterCurrencyCode">>;

export interface RowRateDisplay {
  /** Monto a mostrar en la fila (ya con signo). */
  value: Money;
  /** El movimiento no tiene cotización resuelta: la fila lo marca. */
  noRate: boolean;
}

/**
 * Qué muestra una fila de movimiento cuando falta una cotización.
 *
 * Caso captura: se tipeó en otra moneda y no había tasa, así que `amount`
 * quedó en 0 como placeholder (A3). Mostrar ese 0 en la moneda de la cuenta
 * se lee como un gasto de cero; lo que sí es un dato real es lo que el
 * usuario escribió (`original_*`), y eso es lo que se muestra.
 *
 * Caso base: `amount` es real pero no hay `amount_base`; el valor se deja
 * igual y solo se marca. Los ajustes y las transferencias normales quedan
 * afuera, igual que en `classifyCashFlow`; una transferencia entre monedas sin
 * `counter_amount` (#020) sí se marca.
 */
export function rowRateDisplay(tx: RowRateInput, value: Money): RowRateDisplay {
  if (!isMissingRate(tx)) return { value, noRate: false };

  const missingCaptureRate = hasMissingCaptureRate(tx);

  if (missingCaptureRate && tx.originalAmount !== null && tx.originalCurrency !== null) {
    const signed = tx.kind === "expense" ? -tx.originalAmount : tx.originalAmount;
    return { value: money(signed, tx.originalCurrency), noRate: true };
  }
  return { value, noRate: true };
}

/** Atajo para las listas: el valor firmado de la fila (gasto en negativo) ya resuelto contra la falta de cotización. */
export function transactionRowRate(tx: RowRateInput & Pick<TransactionRow, "amount" | "currencyCode">): RowRateDisplay {
  return rowRateDisplay(tx, money(tx.kind === "expense" ? -tx.amount : tx.amount, tx.currencyCode));
}

/**
 * Neto del día para el encabezado de la lista. Si no entró ningún movimiento
 * al neto y hubo al menos uno sin cotización, el 0 no es un resultado sino
 * ausencia de datos: `onlyExcluded` le dice a la UI que no lo muestre.
 */
export function dayNetSummary(txs: readonly (RowRateInput)[]): { total: bigint; onlyExcluded: boolean } {
  let total = 0n;
  let included = 0;
  let excluded = 0;
  for (const tx of txs) {
    const { bucket, magnitude } = classifyCashFlow(tx);
    if (bucket === "inflow") {
      total += magnitude;
      included++;
    } else if (bucket === "outflow") {
      total -= magnitude;
      included++;
    } else if (bucket === "needsFx") excluded++;
  }
  return { total, onlyExcluded: included === 0 && excluded > 0 };
}

/**
 * Valor firmado de una fila vista desde UNA cuenta ("Movimientos de esta
 * cuenta"). Una transferencia que sale de `accountId` (incluido un pago de
 * tarjeta) resta del saldo — igual que `computeTransactionEffects` y
 * `recompute_account_balance` —, así que se muestra en negativo. El lado que
 * la recibe lo resuelve quien llama (usa `counterAmount` en otra moneda).
 */
export function accountTransactionRowRate(
  tx: RowRateInput & Pick<TransactionRow, "amount" | "currencyCode" | "accountId">,
  accountId: string
): RowRateDisplay {
  const row = transactionRowRate(tx);
  if (tx.kind !== "transfer" || tx.accountId !== accountId) return row;
  return { ...row, value: money(-row.value.amount, row.value.currency) };
}
