import type { HouseholdMemberRow, TransactionRow } from "@/lib/db/schema";
import { canUndoCollect, type InvoiceActor } from "@/lib/repos/invoices-repo";

export interface UndoAccess {
  allowed: boolean;
  /** Quienes cobraron (autores de las patas), por nombre; vacío si se permite o no se conocen. Para explicar quién sí puede. */
  collectorNames: string[];
}

/**
 * C11 (opción A) — ¿puede esta persona deshacer (o rehacer) el cobro? Misma regla que el repo
 * (`canUndoCollect`), que la vuelve a validar antes de escribir: acá solo se decide si se muestra la acción
 * o la línea que explica quién puede, en vez de un botón que falla.
 */
export function undoAccess(legs: readonly Pick<TransactionRow, "createdBy">[], actor: InvoiceActor | null, members: readonly Pick<HouseholdMemberRow, "profileId" | "displayName">[]): UndoAccess {
  if (actor === null) return { allowed: false, collectorNames: [] };
  if (canUndoCollect(legs, actor)) return { allowed: true, collectorNames: [] };
  const names = [...new Set(legs.map((l) => l.createdBy))].map((id) => members.find((m) => m.profileId === id)?.displayName).filter((n): n is string => !!n);
  return { allowed: false, collectorNames: names };
}
