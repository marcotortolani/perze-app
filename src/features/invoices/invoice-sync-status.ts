import { getDb } from "@/lib/db/client";
import type { OutboxEntryRow } from "@/lib/db/schema";

/**
 * C06 — estado de sync de UNA factura, leído del outbox. Como el FIFO es por entidad, una pata puede
 * subir antes que su pasivo o su factura y fallar; converge cuando la otra sube. Esto le dice al detalle
 * si "el cobro" ya está en el servidor o hay algo trabado (Más → Sincronización).
 *
 * Entradas que cuentan: `invoices/<id>`, patas con `payload.invoiceId === id` y las cuentas `payable`
 * de esas patas (su insert es lo que más se demora: v5, se crea en el primer cobro).
 */
export type InvoiceSyncState = "synced" | "syncing" | "attention";

export interface InvoiceSyncStatus {
  state: InvoiceSyncState;
  /** Entradas todavía en camino (`pending` o `syncing`). */
  pendingCount: number;
  /** `failed` (reintentando con backoff) o `dead` (agotó reintentos). */
  failedCount: number;
  /** Quedó una entrada en `conflict` (otro dispositivo cobró o editó primero). */
  conflictCount: number;
}

export function summarizeInvoiceSync(entries: readonly Pick<OutboxEntryRow, "status">[]): InvoiceSyncStatus {
  const count = (pred: (s: OutboxEntryRow["status"]) => boolean) => entries.filter((e) => pred(e.status)).length;
  const pendingCount = count((s) => s === "pending" || s === "syncing");
  const failedCount = count((s) => s === "failed" || s === "dead");
  const conflictCount = count((s) => s === "conflict");
  const state: InvoiceSyncState = failedCount > 0 || conflictCount > 0 ? "attention" : pendingCount > 0 ? "syncing" : "synced";
  return { state, pendingCount, failedCount, conflictCount };
}

/** Entradas del outbox que pertenecen al cobro de la factura (ver arriba). */
export async function invoiceOutboxEntries(invoiceId: string): Promise<OutboxEntryRow[]> {
  const all = await getDb().outbox.toCollection().toArray();
  const legEntries = all.filter((e) => e.table === "transactions" && (e.payload as { invoiceId?: unknown } | null)?.invoiceId === invoiceId);
  const payableIds = new Set<string>();
  for (const e of legEntries) {
    const p = e.payload as { accountId?: unknown; counterAccountId?: unknown };
    for (const id of [p.accountId, p.counterAccountId]) if (typeof id === "string") payableIds.add(id);
  }
  const payables = new Set<string>();
  for (const id of payableIds) if ((await getDb().accounts.get(id))?.kind === "payable") payables.add(id);
  return all.filter((e) => (e.table === "invoices" && e.entityId === invoiceId) || legEntries.includes(e) || (e.table === "accounts" && payables.has(e.entityId)));
}

export async function invoiceSyncStatus(invoiceId: string): Promise<InvoiceSyncStatus> {
  return summarizeInvoiceSync(await invoiceOutboxEntries(invoiceId));
}

/**
 * Estado de sync de TODAS las facturas con algo en el outbox, de una pasada (la lista pinta "falta
 * sincronizar" por fila). Solo cuenta la factura y sus patas: los pasivos que se crean en el primer cobro
 * se ven en el detalle (`invoiceOutboxEntries`), que es donde se explica. Una factura ausente = sincronizada.
 */
export async function invoiceSyncStates(): Promise<Record<string, InvoiceSyncState>> {
  const all = await getDb().outbox.toCollection().toArray();
  const byInvoice = new Map<string, OutboxEntryRow[]>();
  for (const e of all) {
    const id = e.table === "invoices" ? e.entityId : e.table === "transactions" ? (e.payload as { invoiceId?: unknown } | null)?.invoiceId : undefined;
    if (typeof id === "string") byInvoice.set(id, [...(byInvoice.get(id) ?? []), e]);
  }
  const states: Record<string, InvoiceSyncState> = {};
  for (const [id, entries] of byInvoice) states[id] = summarizeInvoiceSync(entries).state;
  return states;
}
