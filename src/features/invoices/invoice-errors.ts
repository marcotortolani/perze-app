import { GeneratedTransactionLockedError } from "@/lib/repos/transactions-repo";
import { InvoicingConflictError } from "./invoice-conflicts";

/** Códigos de `InvoiceError`; cada uno es la clave de `invoicing.errors.<code>` (ES/EN/PT). */
export const INVOICE_ERROR_CODES = [
  "notFound",
  "invalidStatus",
  "accountNotFound",
  "accountNotShared",
  "accountArchived",
  "accountNotSpendable",
  "currencyMismatch",
  "partnerNotFound",
  "partnerArchived",
  "tagNotFound",
  "incomplete",
  "alreadyCollected",
  "collectedLocked",
  "voidCollected",
  "draftEmpty",
  "invalidAmount",
  "invalidPartnerShare",
  "invalidDate",
] as const;

export type InvoiceErrorCode = (typeof INVOICE_ERROR_CODES)[number];

export class InvoiceError extends Error {
  constructor(readonly code: InvoiceErrorCode) {
    super(`Factura: ${code}`);
    this.name = "InvoiceError";
  }
}

/** C11 (opción A) — deshacer el cobro lo hace quien cobró o un owner/admin. `collectorIds` = quienes crearon las patas. */
export class UndoCollectNotAllowedError extends Error {
  constructor(readonly collectorIds: readonly string[]) {
    super("Solo quien cobró o un admin pueden deshacer este cobro.");
    this.name = "UndoCollectNotAllowedError";
  }
}

export type InvoiceErrorMessageKey = InvoiceErrorCode | "undoNotAllowed" | "generatedTransactionLocked" | "keepLocalBlocked" | "conflictMismatch";

/**
 * Clave i18n (`invoicing.errors.<clave>`) de un error tipado de Facturación, o `null` si no es de acá y
 * el llamador tiene que tratarlo como un fallo genérico. Un solo mapa para el detalle, el cobro, el
 * deshacer, el rehacer y los conflictos: una pantalla nunca muestra el `message` en español del Error.
 */
export function invoiceErrorKey(error: unknown): InvoiceErrorMessageKey | null {
  if (error instanceof InvoiceError) return error.code;
  if (error instanceof UndoCollectNotAllowedError) return "undoNotAllowed";
  if (error instanceof GeneratedTransactionLockedError) return "generatedTransactionLocked";
  if (error instanceof InvoicingConflictError) return error.code;
  return null;
}
