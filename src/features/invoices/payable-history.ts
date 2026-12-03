import type { InvoiceRow, TransactionRow } from "@/lib/db/schema";
import { computeTransactionEffects } from "@/lib/repos/balance-effects";

/** Lo mínimo de un movimiento para armar su fila en el historial de un pasivo. */
export type PayableHistoryTx = Pick<
  TransactionRow,
  "id" | "kind" | "accountId" | "counterAccountId" | "amount" | "counterAmount" | "currencyCode" | "counterCurrencyCode" | "amountBase" | "invoiceId" | "invoiceLeg" | "note"
>;

export type PayableEntryType =
  /** Lo generó el cobro de una factura (`invoiceId` + `invoiceLeg`). */
  | "invoice"
  /** Plata que sale de otra cuenta hacia el pasivo: baja lo que se debe. */
  | "payment"
  /** Ajuste u otro movimiento sin factura. */
  | "other";

export interface PayableEntry {
  type: PayableEntryType;
  /** Factura que originó el movimiento; solo si `type === "invoice"`. */
  invoiceId: string | null;
  /** Cuánto cambia lo que se debe, siempre positivo. */
  amount: bigint;
  /** `"add"`: sube lo que se debe ("+ suma"); `"sub"`: lo baja ("− resta"). */
  direction: "add" | "sub";
}

/**
 * Clasifica un movimiento visto desde el pasivo. El saldo de un pasivo es negativo cuando se debe, así que
 * un efecto negativo sobre la cuenta SUMA deuda y uno positivo la RESTA: el signo sale del mismo cálculo de
 * saldos que usa el repo (`computeTransactionEffects`), nunca de uno propio. `null` si no mueve este pasivo.
 */
export function payableEntry(tx: PayableHistoryTx, liabilityId: string): PayableEntry | null {
  const effect = computeTransactionEffects(tx).find((e) => e.accountId === liabilityId);
  if (effect === undefined || effect.delta === 0n) return null;
  const direction = effect.delta < 0n ? "add" : "sub";
  const amount = effect.delta < 0n ? -effect.delta : effect.delta;
  const type: PayableEntryType = tx.invoiceId !== null && tx.invoiceLeg !== null ? "invoice" : tx.kind === "transfer" && tx.counterAccountId === liabilityId ? "payment" : "other";
  return { type, invoiceId: type === "invoice" ? tx.invoiceId : null, amount, direction };
}

/**
 * "Factura N · cliente" para una fila que vino de una factura. Con la factura en caché sale su número y el
 * cliente; si no, la nota "Factura N" que se escribió al cobrar; y si tampoco hay nota, solo "Factura".
 */
export function invoiceEntryLabel(
  invoice: Pick<InvoiceRow, "number"> | undefined,
  clientName: string | undefined,
  note: string | null,
  labels: { invoice: (number: string) => string; invoiceWithClient: (number: string, client: string) => string; invoiceBare: string }
): string {
  const number = invoice?.number?.trim() ?? "";
  if (number !== "") return clientName ? labels.invoiceWithClient(number, clientName) : labels.invoice(number);
  return note && note.trim() !== "" ? note.trim() : labels.invoiceBare;
}
