import { getDb } from "@/lib/db/client";
import { cardStatementsRepo } from "@/lib/repos/card-statements-repo";
import { debtsRepo } from "@/lib/repos/debts-repo";
import { isLocalDemoData } from "@/lib/demo/demo-session";
import { ensureTransactionOnServer } from "@/lib/offline/ensure-on-server";

const KEY_PREFIX = "pendingCardLink:";

/**
 * "Vínculo pendiente" de un pago de tarjeta: la transferencia ya está
 * guardada (Dexie + outbox) pero todavía no existe en Supabase, así que el
 * resumen y las cuotas no se pudieron apuntar a ella (FK → `23503`).
 * Vive en la tabla `meta` de Dexie (mismo mecanismo que
 * `pendingPurgeFinishKeyFor`) y lo completa `processPendingCardLinks` en
 * cada tick de `useSyncLoop`, ya con el outbox drenado.
 *
 * `statementLinked` existe porque `markPaid` ACUMULA `paid_amount`: si el
 * resumen ya se marcó y falló una cuota, el reintento no puede volver a
 * llamarlo o el pago se contaría dos veces. Las cuotas, en cambio, se
 * resuelven al completar (plan + período del resumen) y solo se tocan las
 * que siguen sin pagar, así que reintentarlas es naturalmente idempotente.
 */
export interface PendingCardLink {
  statementId: string;
  transactionId: string;
  /** Lo aplicado a la tarjeta (moneda de la tarjeta), tal cual iría a `markPaid`. */
  appliedToCard: bigint;
  declareSettled: boolean;
  statementLinked: boolean;
  /** Planes de cuotas de la tarjeta (`kind = 'installment_plan'`) y período del resumen, para hallar las cuotas del ciclo. */
  installmentPlanIds: string[];
  periodStart: string;
  periodEnd: string;
}

export function pendingCardLinkKey(transactionId: string): string {
  return `${KEY_PREFIX}${transactionId}`;
}

async function savePendingCardLink(link: PendingCardLink): Promise<void> {
  await getDb().meta.put({ key: pendingCardLinkKey(link.transactionId), value: link });
}

/**
 * Apunta el resumen y las cuotas del ciclo a la transacción (que ya tiene
 * que existir en el servidor). `true` si quedó todo hecho y no queda rastro;
 * `false` si algo falló: el avance se guarda como vínculo pendiente para el
 * próximo ciclo del sync. Nunca tira — así un error de vinculación no
 * puede hacer que el usuario crea que el pago no se guardó y lo repita.
 */
export async function completeCardLink(link: PendingCardLink): Promise<boolean> {
  let current = link;
  try {
    if (!current.statementLinked) {
      await cardStatementsRepo.markPaid(current.statementId, current.appliedToCard, current.transactionId, current.declareSettled);
      current = { ...current, statementLinked: true };
    }
    for (const planId of current.installmentPlanIds) {
      const schedule = await debtsRepo.listSchedule(planId);
      const dueItems = schedule.filter((item) => !item.paidAt && item.dueDate >= current.periodStart && item.dueDate <= current.periodEnd);
      for (const item of dueItems) await debtsRepo.markInstallmentPaid(item.id, current.transactionId);
    }
  } catch {
    await savePendingCardLink(current);
    return false;
  }
  await getDb().meta.delete(pendingCardLinkKey(link.transactionId));
  return true;
}

/** Guarda el vínculo para completarlo después (el outbox todavía no subió la transacción). */
export async function deferCardLink(link: PendingCardLink): Promise<void> {
  // En demo no hay servidor: el vínculo nunca se podría completar y quedaría
  // para siempre en `meta`.
  if (isLocalDemoData()) return;
  await savePendingCardLink(link);
}

/** Corre en cada tick del sync, después de drenar el outbox. Idempotente; nunca tira. */
export async function processPendingCardLinks(): Promise<void> {
  const rows = await getDb().meta.where("key").startsWith(KEY_PREFIX).toArray();
  for (const row of rows) {
    const link = row.value as PendingCardLink;
    // Mientras la transferencia no esté en el servidor (sin red, o rechazada
    // por el sync), intentar vincular solo daría otro `23503` cada 30 s.
    if (!(await ensureTransactionOnServer(link.transactionId))) continue;
    await completeCardLink(link);
  }
}
