import { getDb } from "@/lib/db/client";
import { debtsRepo } from "@/lib/repos/debts-repo";
import { isLocalDemoData } from "@/lib/demo/demo-session";
import { ensureTransactionOnServer } from "@/lib/offline/ensure-on-server";

const KEY_PREFIX = "pendingDebtLink:";

/**
 * Vínculo pendiente de un pago de deuda: la transferencia ya está guardada
 * (Dexie + outbox) pero `debt_schedule.transaction_id` tiene FK a
 * `transactions` y la fila todavía no subió. Mismo mecanismo que
 * `pending-card-links.ts`; lo completa el tick del sync.
 * Marcar una cuota es idempotente (pisa `paid_at`/`transaction_id` con la
 * misma transacción), así que reintentar nunca duplica nada.
 */
export interface PendingDebtLink {
  transactionId: string;
  scheduleIds: string[];
}

// En demo `deferDebtLink` no persiste nada (no hay servidor); esta memoria
// evita igual que se pague dos veces la misma cuota durante la sesión.
const deferredInMemory = new Set<string>();

/** Cuotas con un pago ya registrado cuyo vínculo todavía no se completó: no se pueden volver a pagar. */
export async function pendingScheduleIds(): Promise<Set<string>> {
  const rows = await getDb().meta.where("key").startsWith(KEY_PREFIX).toArray();
  const ids = new Set(deferredInMemory);
  for (const row of rows) for (const id of (row.value as PendingDebtLink).scheduleIds) ids.add(id);
  return ids;
}

export function pendingDebtLinkKey(transactionId: string): string {
  return `${KEY_PREFIX}${transactionId}`;
}

/** `true` si todas las cuotas quedaron marcadas; `false` y vínculo guardado si algo falló. Nunca tira. */
export async function completeDebtLink(link: PendingDebtLink): Promise<boolean> {
  try {
    for (const scheduleId of link.scheduleIds) await debtsRepo.markInstallmentPaid(scheduleId, link.transactionId);
  } catch {
    await getDb().meta.put({ key: pendingDebtLinkKey(link.transactionId), value: link });
    return false;
  }
  await getDb().meta.delete(pendingDebtLinkKey(link.transactionId));
  return true;
}

export async function deferDebtLink(link: PendingDebtLink): Promise<void> {
  // En demo no hay servidor: el vínculo nunca se completaría.
  if (isLocalDemoData()) {
    for (const id of link.scheduleIds) deferredInMemory.add(id);
    return;
  }
  await getDb().meta.put({ key: pendingDebtLinkKey(link.transactionId), value: link });
}

export async function processPendingDebtLinks(): Promise<void> {
  const rows = await getDb().meta.where("key").startsWith(KEY_PREFIX).toArray();
  for (const row of rows) {
    const link = row.value as PendingDebtLink;
    if (!(await ensureTransactionOnServer(link.transactionId))) continue;
    await completeDebtLink(link);
  }
}
