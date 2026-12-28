import { hasMissingCaptureRate, type MissingRateInput } from "@/lib/fx/missing-rate";
import { convert, type ScaledRate } from "@/lib/fx/rate";
import { money } from "@/lib/money/money";
import { transactionsRepo } from "@/lib/repos/transactions-repo";
import type { TransactionRow } from "@/lib/db/schema";

export interface ResolvePendingFxParams {
  transactionId: string;
  /** Moneda base del household — destino de la conversión. */
  baseCurrency: string;
  /** El rate a aplicar, ya resuelto por el caller (manual, del día, o heredado). */
  rate: ScaledRate;
  quoteKind?: TransactionRow["fxQuoteKind"];
}

/**
 * A4 — la única escritura legítima de un `amount_base` después de la
 * inserción: cuando un movimiento `pending` (`fxRate === null`) se resuelve.
 * Antes de esto no existía ninguna función con este nombre — la lógica
 * vivía duplicada e inline en `accounts/resolve-fx/page.tsx`.
 *
 * Nota de alcance: esto resuelve el padre (`transactions`). La propagación
 * a los hijos (`transaction_splits`/`transaction_shares`) es responsabilidad
 * del trigger `AFTER UPDATE ON transactions` de la migración de F4 (A6) —
 * `transaction_shares` ni siquiera tiene espejo en Dexie hoy (vive solo en
 * Supabase, ver `transaction-shares-repo.ts`), así que no hay nada que este
 * módulo pueda recalcular localmente sin duplicar esa lógica del lado
 * cliente. No se ataca acá para no reinventar un camino de escritura que la
 * migración de F4 ya va a cubrir del lado servidor.
 */
export async function resolvePendingFx({ transactionId, baseCurrency, rate, quoteKind = "custom" }: ResolvePendingFxParams): Promise<TransactionRow> {
  const tx = await transactionsRepo.get(transactionId);
  if (!tx) throw new Error(`Movimiento ${transactionId} no encontrado`);
  if (tx.fxRate !== null) {
    // Ya resuelto — nunca se pisa un rate congelado (misma regla que A4 en update-transaction).
    return tx;
  }

  const amountBase = convert(money(tx.amount, tx.currencyCode), baseCurrency, rate).amount;

  return transactionsRepo.update(transactionId, {
    fxRate: rate,
    fxSource: "manual",
    fxProvider: null,
    fxQuoteKind: quoteKind,
    fxResolvedAt: new Date().toISOString(),
    amountBase,
  });
}

export interface ResolvePendingTransferFxParams {
  transactionId: string;
  /** Rate `currencyCode (origen) -> counterCurrencyCode (destino)`, ya resuelto por el caller. */
  rate: ScaledRate;
}

/**
 * #020 — resuelve una transferencia entre monedas que se guardó sin
 * cotización: completa `counter_amount` (bigint, half-even vía `convert`) y
 * `counter_fx_rate`. `transactionsRepo.update` revierte el efecto viejo y
 * aplica el nuevo, así que el destino se acredita por el mismo camino de
 * Dexie + outbox que cualquier edición; el servidor recalcula el saldo con
 * `recompute_account_balance`. Nunca pisa un `counter_amount` ya resuelto.
 *
 * No toca `fx_rate` / `amount_base` (cuenta origen -> moneda base): esa es la
 * otra conversión y se resuelve con `resolvePendingFx`.
 */
export async function resolvePendingTransferFx({ transactionId, rate }: ResolvePendingTransferFxParams): Promise<TransactionRow> {
  const tx = await transactionsRepo.get(transactionId);
  if (!tx) throw new Error(`Movimiento ${transactionId} no encontrado`);
  if (tx.kind !== "transfer" || tx.counterAmount !== null || tx.counterCurrencyCode === null) return tx;

  const counterAmount = convert(money(tx.amount, tx.currencyCode), tx.counterCurrencyCode, rate).amount;
  return transactionsRepo.update(transactionId, { counterAmount, counterFxRate: rate });
}

/**
 * #055 — captura en otra moneda sin tasa que se puede resolver desde el
 * detalle. Solo gasto e ingreso: en una transferencia habría que recalcular
 * también el destino.
 */
export function canResolveCaptureFx(tx: MissingRateInput): boolean {
  return (tx.kind === "expense" || tx.kind === "income") && hasMissingCaptureRate(tx);
}

export interface ResolvePendingCaptureFxParams {
  transactionId: string;
  /** Moneda base del household. */
  baseCurrency: string;
  /** Rate `originalCurrency -> currencyCode`, ya resuelto por el caller. */
  rate: ScaledRate;
}

/**
 * #055 — completa la primera conversión (moneda tipeada → cuenta):
 * `originalRate` y `amount`. `fxRate` está congelado y no se toca; si ya
 * existe, `amountBase` sigue al monto nuevo (misma regla que
 * `update-transaction.ts`). `transactionsRepo.update` ajusta el saldo y
 * encola. Nunca pisa un `originalRate`.
 */
export async function resolvePendingCaptureFx({ transactionId, baseCurrency, rate }: ResolvePendingCaptureFxParams): Promise<TransactionRow> {
  const tx = await transactionsRepo.get(transactionId);
  if (!tx) throw new Error(`Movimiento ${transactionId} no encontrado`);
  if (!canResolveCaptureFx(tx)) return tx;

  const amount = convert(money(tx.originalAmount!, tx.originalCurrency!), tx.currencyCode, rate);
  // El CHECK `amount_sign` solo acepta 0 con `original_rate` NULL: escribirlo trabaría el outbox.
  if (amount.amount === 0n) throw new Error(`La tasa deja el movimiento ${transactionId} en 0`);

  return transactionsRepo.update(transactionId, {
    amount: amount.amount,
    originalRate: rate,
    amountBase: tx.fxRate === null ? null : convert(amount, baseCurrency, tx.fxRate).amount,
  });
}

/**
 * #055 — patch inverso para "Deshacer". Incluye los `fx*`: si en el medio se
 * resolvió la conversión a base, restaurar solo `amountBase: null` violaría el
 * CHECK `fx_pair`.
 */
export function buildCaptureFxUndoPatch(tx: TransactionRow): Partial<TransactionRow> {
  const { amount, originalRate, amountBase, fxRate, fxSource, fxProvider, fxQuoteKind, fxResolvedAt } = tx;
  return { amount, originalRate, amountBase, fxRate, fxSource, fxProvider, fxQuoteKind, fxResolvedAt };
}
