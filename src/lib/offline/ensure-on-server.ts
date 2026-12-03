import { getDb } from "@/lib/db/client";
import { createClient } from "@/lib/supabase/client";
import { isLocalDemoData } from "@/lib/demo/demo-session";
import { drainOutbox } from "./sync-worker";

/** Hay un INSERT de la transacción todavía en la cola (cualquier estado): la fila no está (o no se sabe si está) en Supabase. */
async function hasPendingInsert(transactionId: string): Promise<boolean> {
  const entries = await getDb().outbox.where("entityId").equals(transactionId).filter((e) => e.table === "transactions" && e.op === "insert").toArray();
  return entries.length > 0;
}

/**
 * Las transacciones se guardan en Dexie + outbox y suben cada 30 s
 * (`use-sync-loop.ts`), pero las tablas que viven solo en Supabase
 * (`card_statements.settlement_transaction_id`, `debt_schedule.transaction_id`,
 * `debts.origin_transaction_id`) tienen FK a `transactions`: escribirlas
 * antes de que la fila exista en el servidor da `23503`. Este helper
 * adelanta el drenaje del outbox y dice si ya se puede apuntar a la
 * transacción.
 *
 * - `true`: sin INSERT pendiente (ya subió, o nunca hizo falta) o lo
 *   acabamos de confirmar.
 * - `false`: demo (no existe en el servidor y nunca va a existir), sin red,
 *   o el drenaje no la confirmó (error, backoff, conflicto). El caller
 *   decide cómo seguir sin fallar: nunca tira.
 *
 * El drenaje pasa por `drainOutbox`, que ya corre bajo `withSyncLock`
 * (`sync-mutex.ts`): no se pisa con el tick del loop.
 */
export async function ensureTransactionOnServer(transactionId: string): Promise<boolean> {
  // Demo: 100% local, jamás se habla con Supabase.
  if (isLocalDemoData()) return false;
  try {
    if (!(await hasPendingInsert(transactionId))) return true;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
    await drainOutbox(createClient());
    return !(await hasPendingInsert(transactionId));
  } catch {
    return false;
  }
}
