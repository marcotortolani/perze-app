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
 * Único predicado de "sin cotización" (#053): lo comparten la fila, el neto del
 * día y los agregados (`classifyCashFlow`). Transferencias y ajustes quedan
 * afuera: no son `needs_fx`.
 */
export function isMissingRate(tx: MissingRateInput): boolean {
  if (tx.kind === "transfer" || tx.kind === "adjustment") return false;
  return hasMissingCaptureRate(tx) || tx.fxRate === null || tx.amountBase === null;
}

/** Cuántos movimientos no tienen cotización — el conteo que muestran el Home y la lista (#053). */
export function countMissingRate(txs: readonly MissingRateInput[]): number {
  let count = 0;
  for (const tx of txs) if (isMissingRate(tx)) count += 1;
  return count;
}
