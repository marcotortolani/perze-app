import { getDb } from "../db/client";
import type { ConflictRecordRow, InvoicePartnerRow, InvoiceRow, TransactionRow } from "../db/schema";
import type { RawInvoicePartner } from "../offline/hydrate";
import { assertConflictMatches, mergeKeepLocalInvoice, normalizeServerInvoiceRow } from "@/features/invoices/invoice-conflicts";
import { outbox } from "../offline/outbox";
import { transactionsRepo } from "./transactions-repo";
import { nowIso } from "./ids";
import { clearOverwrittenAccounts, readOverwrittenAccounts } from "../offline/terminal-balance";

function bigintOrNull(value: unknown): bigint | null {
  return value === null || value === undefined ? null : BigInt(value as string);
}

/** El servidor guarda `transactions` en snake_case con bigint como string — la vuelta exacta de `sync-config.ts#toRow`. Exportada para el fallback offline del descarte (`outbox-actions.ts`). */
export function fromServerTransaction(server: Record<string, unknown>): TransactionRow {
  return {
    id: server.id as string,
    householdId: server.household_id as string,
    createdBy: server.created_by as string,
    kind: server.kind as TransactionRow["kind"],
    occurredAt: server.occurred_at as string,
    accountId: server.account_id as string,
    counterAccountId: server.counter_account_id as string | null,
    amount: BigInt(server.amount as string),
    currencyCode: server.currency_code as string,
    originalAmount: bigintOrNull(server.original_amount),
    originalCurrency: server.original_currency as string | null,
    originalRate: bigintOrNull(server.original_rate),
    fxRate: bigintOrNull(server.fx_rate),
    fxSource: server.fx_source as TransactionRow["fxSource"],
    fxProvider: server.fx_provider as string | null,
    fxQuoteKind: server.fx_quote_kind as string | null,
    fxResolvedAt: server.fx_resolved_at as string | null,
    amountBase: bigintOrNull(server.amount_base),
    counterAmount: bigintOrNull(server.counter_amount),
    counterCurrencyCode: server.counter_currency_code as string | null,
    counterFxRate: bigintOrNull(server.counter_fx_rate),
    categoryId: server.category_id as string | null,
    payeeId: server.payee_id as string | null,
    note: server.note as string | null,
    attachments: (server.attachments as TransactionRow["attachments"]) ?? [],
    location: server.location as TransactionRow["location"],
    status: server.status as TransactionRow["status"],
    visibility: server.visibility as TransactionRow["visibility"],
    recurringId: server.recurring_id as string | null,
    recurringOccurrenceDate: server.recurring_occurrence_date as string | null,
    installmentGroupId: server.installment_group_id as string | null,
    installmentNumber: server.installment_number as number | null,
    installmentTotal: server.installment_total as number | null,
    createdAt: server.created_at as string,
    updatedAt: server.updated_at as string,
    deletedAt: server.deleted_at as string | null,
    clientRev: server.client_rev as number,
    source: server.source as TransactionRow["source"],
    tradeId: server.trade_id as string | null,
    invoiceId: (server.invoice_id as string | null | undefined) ?? null,
    invoiceLeg: (server.invoice_leg as TransactionRow["invoiceLeg"] | undefined) ?? null,
    syncState: "ok",
    syncError: null,
  };
}

/** TEC-05: un conflicto de insert o un payload viejo/parcial no trae una fila de servidor válida — `null` en vez de lanzar. */
function tryServerTransaction(server: Record<string, unknown>): TransactionRow | null {
  try {
    return fromServerTransaction(server);
  } catch {
    return null;
  }
}

/** Tablas de Facturación con `conflictSensitive` (#066): factura y socio. Las patas son `transactions` y ya pasan por el flujo de arriba. */
const INVOICING_CONFLICT_TABLES = ["invoices", "invoice_partners"] as const;

function isInvoicingConflict(conflict: ConflictRecordRow): boolean {
  return (INVOICING_CONFLICT_TABLES as readonly string[]).includes(conflict.table);
}

/**
 * Facturación (#067): `keepLocal`/`keepServer` para `invoices` e `invoice_partners`. Son filas raíz sin
 * saldos ni hijos propios, así que alcanza con reemplazar la fila y limpiar el conflicto. El caso típico
 * es el doble cobro offline: la pata perdedora ya la descartó `sync-worker` y acá el usuario se queda
 * con la factura del servidor (cobrada por el otro dispositivo) o con la local.
 */
async function resolveInvoicingConflict(conflict: ConflictRecordRow, keep: "local" | "server"): Promise<void> {
  const db = getDb();
  const isInvoice = conflict.table === "invoices";
  // B4 — antes de escribir: id y hogar del conflicto tienen que coincidir con la fila local y la del servidor.
  const localRow = isInvoice ? await db.invoices.get(conflict.entityId) : await db.invoicePartners.get(conflict.entityId);
  assertConflictMatches(conflict.entityId, conflict.localPayload, conflict.serverPayload, localRow?.householdId);
  // Import diferido: `hydrate.ts` arrastra el cliente de Supabase (y su validación de env) y este módulo
  // lo importan pantallas y tests que nunca resuelven facturas.
  const { invoiceFromRow, invoicePartnerFromRow } = await import("../offline/hydrate");
  const serverRev = (conflict.serverPayload.client_rev as number | undefined) ?? 0;
  const nextRev = serverRev + 1;
  const serverInvoice = isInvoice ? invoiceFromRow(normalizeServerInvoiceRow(conflict.serverPayload)) : null;
  const serverPartner = isInvoice ? null : invoicePartnerFromRow(conflict.serverPayload as unknown as RawInvoicePartner);
  // Se calcula antes de abrir la transacción: si `keepLocal` está bloqueado no se escribe nada.
  const mergedInvoice = isInvoice && keep === "local" ? { ...mergeKeepLocalInvoice(conflict.localPayload as unknown as InvoiceRow, serverInvoice!), clientRev: nextRev, updatedAt: nowIso() } : null;

  await db.transaction("rw", db.invoices, db.invoicePartners, db.outbox, db.conflicts, async () => {
    await outbox.clearConflict(conflict.table, conflict.entityId);
    if (keep === "server") {
      if (serverInvoice) await db.invoices.put(serverInvoice);
      else await db.invoicePartners.put(serverPartner!);
    } else if (mergedInvoice) {
      await db.invoices.put(mergedInvoice);
      await outbox.enqueue({ table: "invoices", op: "update", entityId: conflict.entityId, payload: mergedInvoice, clientRev: nextRev });
    } else {
      const local: InvoicePartnerRow = { ...(conflict.localPayload as unknown as InvoicePartnerRow), clientRev: nextRev, updatedAt: nowIso() };
      await db.invoicePartners.put(local);
      await outbox.enqueue({ table: "invoice_partners", op: "update", entityId: conflict.entityId, payload: local, clientRev: nextRev });
    }
    await db.conflicts.delete(conflict.id);
  });
}

/**
 * CQ — resolución de conflictos de sync. Solo cubre `transactions` (la
 * única tabla marcada `conflictSensitive` en `sync-config.ts` hoy) — ver
 * la nota ahí sobre por qué el resto no lo necesita todavía.
 */
export const conflictsRepo = {
  async listForHousehold(householdId: string): Promise<ConflictRecordRow[]> {
    const all = await getDb().conflicts.toArray();
    return all.filter((c) => c.table === "transactions" && (c.localPayload as { householdId?: string }).householdId === householdId);
  },

  /** Conflictos de facturas y socios del hogar (#067). Aparte de `listForHousehold`: la pantalla de Sync todavía no sabe resumirlos (#070). */
  async listInvoicingForHousehold(householdId: string): Promise<ConflictRecordRow[]> {
    const all = await getDb().conflicts.toArray();
    return all.filter((c) => isInvoicingConflict(c) && (c.localPayload as { householdId?: string }).householdId === householdId);
  },

  /** Se queda con la edición local: la vuelve a subir como si acabara de editarse sobre la revisión actual del servidor. */
  async keepLocal(conflict: ConflictRecordRow): Promise<void> {
    if (isInvoicingConflict(conflict)) return resolveInvoicingConflict(conflict, "local");
    const db = getDb();
    const serverRev = (conflict.serverPayload.client_rev as number | undefined) ?? 0;
    const nextRev = serverRev + 1;
    const local = conflict.localPayload as unknown as TransactionRow;
    const updated: TransactionRow = { ...local, clientRev: nextRev, syncState: "ok", syncError: null, updatedAt: nowIso() };
    // C4 — enqueue en la misma transacción que la escritura (ver nota en accounts-repo.ts).
    await db.transaction("rw", db.transactions, db.accounts, db.outbox, db.conflicts, db.meta, async () => {
      // TEC-05: si el pull ya pisó el saldo mientras el conflicto esperaba,
      // la edición local no está en él — se re-aplica (menos el efecto de
      // la fila del servidor que sí está). Sin marca, el saldo optimista
      // sigue ahí y no hay nada que hacer.
      const overwritten = await readOverwrittenAccounts(conflict.entityId);
      if (overwritten.size > 0) {
        await transactionsRepo.reapplyLocalEffect(local, tryServerTransaction(conflict.serverPayload), overwritten);
        await clearOverwrittenAccounts(conflict.entityId);
      }
      await db.transactions.put(updated);
      // La entrada vieja que disparó este conflicto sigue en `"conflict"` —
      // hay que sacarla antes de encolar la nueva, si no queda una
      // huérfana para siempre (ver `outbox.clearConflict`).
      await outbox.clearConflict("transactions", conflict.entityId);
      await outbox.enqueue({ table: "transactions", op: "update", entityId: conflict.entityId, payload: updated, clientRev: nextRev });
      await db.conflicts.delete(conflict.id);
    });
  },

  /** Se queda con la versión del servidor: pisa la fila local con lo que ya ganó del otro lado. */
  async keepServer(conflict: ConflictRecordRow): Promise<void> {
    if (isInvoicingConflict(conflict)) return resolveInvoicingConflict(conflict, "server");
    const db = getDb();
    const serverRow = fromServerTransaction(conflict.serverPayload);
    await db.transaction("rw", db.transactions, db.accounts, db.outbox, db.conflicts, db.meta, async () => {
      // TEC-05: con el saldo ya pisado por el pull ninguno de los dos pasos
      // debe tocarlo (revertir lo local y sumar lo del servidor lo
      // descuadraba por el delta de la edición).
      const overwritten = await readOverwrittenAccounts(conflict.entityId);
      // discardLocal + adoptServerRow y no un `put` directo: la edición
      // local ya movió el saldo optimistamente, y el put no lo devolvía —
      // la cuenta quedaba desfasada por el delta de la edición hasta el
      // próximo pull (offline: indefinidamente).
      await transactionsRepo.discardLocal(conflict.entityId, { skipBalanceAccounts: overwritten });
      await transactionsRepo.adoptServerRow(serverRow, { skipBalanceAccounts: overwritten });
      await clearOverwrittenAccounts(conflict.entityId);
      await outbox.clearConflict("transactions", conflict.entityId);
      await db.conflicts.delete(conflict.id);
    });
  },
};
