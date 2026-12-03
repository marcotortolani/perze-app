import type { AccountRow, TransactionRow } from "@/lib/db/schema";
import { isSpendableAccount, LIABILITY_ACCOUNT_KINDS } from "@/lib/analytics/balances";

type ConvertibleFields = Pick<
  TransactionRow,
  "kind" | "tradeId" | "recurringId" | "installmentGroupId" | "originalAmount" | "originalRate" | "deletedAt"
>;

/**
 * Qué movimientos pueden pasar a "ajuste de saldo". Función pura para que la
 * UI y el test usen la misma regla.
 *
 * - Solo `expense`/`income`: una transferencia mueve dos cuentas y un
 *   `investing` pertenece a su trade.
 * - Sin `installmentGroupId`: una cuota es una compra real repartida; pasar
 *   una sola a ajuste dejaría el plan de cuotas incoherente.
 * - Sin `tradeId`, `recurringId`: el vínculo (trade, regla) quedaría apuntando
 *   a una fila que ya no es lo que ellos generaron.
 * - Sin splits ni shares de familia (`hasChildren`): un ajuste no tiene
 *   categoría ni se reparte; convertirlo dejaría hijos huérfanos y rompería J7.
 * - Sin placeholder de captura pendiente (`original_amount` con
 *   `original_rate` NULL): ahí `amount` es un 0 de relleno, no un monto real.
 */
export function canConvertToAdjustment(tx: ConvertibleFields, hasChildren: boolean): boolean {
  if (tx.deletedAt !== null) return false;
  if (tx.kind !== "expense" && tx.kind !== "income") return false;
  if (tx.tradeId !== null || tx.recurringId !== null || tx.installmentGroupId !== null) return false;
  if (hasChildren) return false;
  if (tx.originalAmount !== null && tx.originalRate === null) return false;
  return true;
}

/**
 * "Era un pago (no un gasto)": solo un gasto sin trade, y solo si hay a dónde
 * mandarlo (alguna cuenta pasiva activa distinta del origen).
 */
export function canMarkAsPayment(tx: Pick<TransactionRow, "kind" | "tradeId" | "accountId" | "deletedAt">, accounts: readonly Pick<AccountRow, "id" | "kind" | "archivedAt">[]): boolean {
  if (tx.deletedAt !== null || tx.kind !== "expense" || tx.tradeId !== null) return false;
  return accounts.some((a) => a.archivedAt === null && a.id !== tx.accountId && LIABILITY_ACCOUNT_KINDS.has(a.kind) && isSpendableAccount(a));
}

type AdjustmentPatchFields = "kind" | "amount" | "amountBase" | "categoryId" | "payeeId" | "originalAmount" | "originalCurrency" | "originalRate" | "note";

/**
 * Parche que convierte un gasto/ingreso mal cargado en un ajuste de saldo.
 *
 * El saldo de la cuenta no cambia: `computeTransactionEffects` da `-amount`
 * para un gasto y `+amount` para un ajuste negativo (lo mismo con el ingreso).
 * Por eso el signo del ajuste es el del efecto que el movimiento ya tenía.
 *
 * `amountBase` solo cambia de signo, NO se recalcula: `CLAUDE.md` dice que
 * fuera de pending → resuelto un `amount_base` no se toca nunca, y acá no se
 * está re-valuando nada — se invierte el signo de un valor ya derivado con
 * el `fx_rate` congelado, que queda igual. Si era `pending` (`amountBase` y
 * `fxRate` NULL) sigue `pending`: no se inventa cotización. Por eso el parche
 * ni siquiera menciona `fxRate`/`fxSource`.
 *
 * Un ajuste está siempre en la moneda de la cuenta (igual que
 * `reconcile/page.tsx`), así que `original_*` pasa a NULL; no tiene categoría
 * ni comercio (queda fuera de presupuestos y de gasto por categoría, que es
 * el punto de la corrección).
 */
export function buildAdjustmentPatch(tx: Pick<TransactionRow, "kind" | "amount" | "amountBase" | "note">, adjustmentNote: string): Pick<TransactionRow, AdjustmentPatchFields> {
  const sign = tx.kind === "expense" ? -1n : 1n;
  const userNote = tx.note?.trim();
  return {
    kind: "adjustment",
    amount: tx.amount * sign,
    amountBase: tx.amountBase === null ? null : tx.amountBase * sign,
    categoryId: null,
    payeeId: null,
    originalAmount: null,
    originalCurrency: null,
    originalRate: null,
    note: userNote ? `${userNote} · ${adjustmentNote}` : adjustmentNote,
  };
}

/** Patch inverso para "Deshacer": restaura exactamente los campos que `buildAdjustmentPatch` pisó. */
export function buildAdjustmentUndoPatch(tx: Pick<TransactionRow, AdjustmentPatchFields>): Pick<TransactionRow, AdjustmentPatchFields> {
  return {
    kind: tx.kind,
    amount: tx.amount,
    amountBase: tx.amountBase,
    categoryId: tx.categoryId,
    payeeId: tx.payeeId,
    originalAmount: tx.originalAmount,
    originalCurrency: tx.originalCurrency,
    originalRate: tx.originalRate,
    note: tx.note,
  };
}
