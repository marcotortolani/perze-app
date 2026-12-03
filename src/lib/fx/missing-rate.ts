import type { TransactionKind } from "@/lib/db/schema";

/**
 * Campos mínimos para decidir si un movimiento no tiene cotización. Todos los
 * campos salvo `kind` y `amountBase` son opcionales: los callers que solo
 * tienen esos dos (agregados viejos) siguen compilando y se comportan igual.
 */
export interface MissingRateInput {
  kind: TransactionKind;
  amountBase: bigint | null;
  fxRate?: bigint | null;
  originalAmount?: bigint | null;
  originalCurrency?: string | null;
  originalRate?: bigint | null;
  /** Moneda de la transacción (la de la cuenta origen). Solo la usa la regla de transferencias (#020). */
  currencyCode?: string | null;
  counterAmount?: bigint | null;
  /** Moneda de la cuenta destino de una transferencia. */
  counterCurrencyCode?: string | null;
}

/**
 * Captura en otra moneda sin tasa: `amount` quedó en 0 como placeholder (A3) y
 * el dato real está en `original_*`. `amountBase` no es null en ese caso, por
 * eso no alcanza con mirarlo.
 */
export function hasMissingCaptureRate(tx: MissingRateInput): boolean {
  return (
    (tx.originalRate ?? null) === null &&
    (tx.originalAmount ?? null) !== null &&
    (tx.originalCurrency ?? null) !== null
  );
}

/**
 * Transferencia que cruza monedas y quedó sin `counter_amount` (#020): no hubo
 * cotización al guardarla, así que el destino todavía no recibió nada. Sin los
 * dos códigos de moneda no se puede afirmar el cruce y se devuelve false
 * (mismo criterio que una transferencia de misma moneda: 1:1).
 */
export function isPendingTransfer(tx: MissingRateInput): boolean {
  if (tx.kind !== "transfer") return false;
  if ((tx.counterAmount ?? null) !== null) return false;
  const from = tx.currencyCode ?? null;
  const to = tx.counterCurrencyCode ?? null;
  return from !== null && to !== null && from !== to;
}

/**
 * Único predicado de "sin cotización" (#053): lo comparten la fila, el neto del
 * día y los agregados (`classifyCashFlow`). Los ajustes quedan afuera. Una
 * transferencia solo cuenta cuando cruza monedas sin `counter_amount` (#020);
 * las demás no son `needs_fx`. `classifyCashFlow` la clasifica `needsFx` con
 * magnitud 0n: la cuentan los banners (Home, lista, períodos) pero nunca suma.
 */
export function isMissingRate(tx: MissingRateInput): boolean {
  if (tx.kind === "transfer") return isPendingTransfer(tx);
  if (tx.kind === "adjustment") return false;
  return hasMissingCaptureRate(tx) || tx.fxRate === null || tx.amountBase === null;
}

/** Cuántos movimientos no tienen cotización — el conteo que muestran el Home y la lista (#053). */
export function countMissingRate(txs: readonly MissingRateInput[]): number {
  let count = 0;
  for (const tx of txs) if (isMissingRate(tx)) count += 1;
  return count;
}
