import type { RecurringRuleRow, TransactionRow } from "@/lib/db/schema";

export type AnnounceableTransaction = Pick<TransactionRow, "id" | "source" | "recurringId" | "createdAt" | "deletedAt">;
export type AnnounceableRule = Pick<RecurringRuleRow, "name" | "archivedAt">;

export interface RecurringAnnouncement {
  /** Movimientos que entran en el aviso "se cargó solo" (y que "Deshacer" borra). */
  ids: string[];
  /** Nombre de la regla cuando hay un solo movimiento; `""` en cualquier otro caso. */
  singleName: string;
}

/**
 * Qué movimientos recurrentes anunciar con "{name} se cargó solo" + "Deshacer".
 *
 * Quedan afuera los movimientos ya borrados (`deletedAt`) y los de reglas
 * archivadas o que no existen en la copia local: avisar de una regla que el
 * usuario ya archivó es justo el bug de "Monotributo Pau", y ofrecer
 * deshacer algo borrado no tiene sentido. Con `announcedAt` solo entra lo
 * creado después del último aviso; sin él (primer aviso) entra todo lo vivo.
 *
 * El nombre sale de la misma selección, así nunca nombra una regla excluida.
 */
export function selectRecurringAnnouncement(
  transactions: readonly AnnounceableTransaction[],
  rulesById: ReadonlyMap<string, AnnounceableRule>,
  announcedAt: string | null,
): RecurringAnnouncement {
  const rows = transactions.filter((tx) => {
    if (tx.source !== "recurring" || tx.deletedAt !== null) return false;
    if (announcedAt && tx.createdAt <= announcedAt) return false;
    const rule = tx.recurringId ? rulesById.get(tx.recurringId) : undefined;
    return rule !== undefined && rule.archivedAt === null;
  });
  const singleName = rows.length === 1 ? (rulesById.get(rows[0]!.recurringId!)?.name ?? "") : "";
  return { ids: rows.map((r) => r.id), singleName };
}
