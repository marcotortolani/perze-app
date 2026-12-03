import type { AccountRow, TransactionRow } from "@/lib/db/schema";

/** Lo mínimo de un movimiento que hace falta para rastrear dónde se acumuló un pasivo. */
type LegLike = Pick<TransactionRow, "kind" | "accountId" | "counterAccountId" | "invoiceId" | "occurredAt" | "createdAt" | "deletedAt">;

/**
 * Cuenta de origen por defecto al pagar un pasivo de Facturación: donde se acumuló, es decir la cuenta de
 * cobro de las facturas que lo subieron. Cada cobro genera una transferencia pasivo → cuenta de cobro
 * (`invoiceId` no nulo y `accountId` = el pasivo); si hay varias cuentas gana la del último cobro. Una cuenta
 * de cobro que ya no se puede usar (archivada, pasivo, borrada) se salta y se prueba la anterior: `sources`
 * trae solo las que se ofrecen como origen. `null` si ninguna sirve — ahí la persona elige.
 */
export function defaultPaymentSourceId(liabilityId: string, transactions: readonly LegLike[], sources: readonly Pick<AccountRow, "id">[]): string | null {
  const allowed = new Set(sources.map((s) => s.id));
  const legs = transactions
    .filter((tx) => tx.deletedAt === null && tx.kind === "transfer" && tx.invoiceId !== null && tx.accountId === liabilityId && tx.counterAccountId !== null)
    .sort((a, b) => (a.occurredAt === b.occurredAt ? (a.createdAt < b.createdAt ? 1 : -1) : a.occurredAt < b.occurredAt ? 1 : -1));
  for (const leg of legs) {
    if (leg.counterAccountId !== null && allowed.has(leg.counterAccountId)) return leg.counterAccountId;
  }
  return null;
}
