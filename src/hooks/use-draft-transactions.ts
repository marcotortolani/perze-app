"use client";

import { useQuery } from "@tanstack/react-query";
import { transactionsRepo } from "@/lib/repos/transactions-repo";
import { useInvalidateAfterTransactionWrite } from "./use-transactions";

/**
 * #087 — la key cuelga de `["transactions", householdId]` a propósito: toda
 * escritura de movimientos ya invalida ese prefijo (`useInvalidateAfterTransactionWrite`),
 * así que confirmar, descartar, deshacer o editar un borrador refresca la
 * bandeja sin una invalidación propia.
 */
export function draftTransactionsKey(householdId: string) {
  return ["transactions", householdId, "drafts"] as const;
}

/** Borradores vivos ("Por revisar"), el más nuevo primero. No cuentan en saldos ni análisis hasta confirmarse. */
export function useDraftTransactions(householdId: string | undefined) {
  return useQuery({
    queryKey: draftTransactionsKey(householdId ?? ""),
    queryFn: () => transactionsRepo.listDrafts(householdId!),
    enabled: !!householdId,
  });
}

/**
 * Confirmar un borrador (`draft` → `cleared`). Mueve el saldo de la cuenta, así que invalida lo mismo que
 * cualquier otra escritura de movimiento (movimientos + cuentas). Descartar no vive acá: es
 * `useDeleteTransactionWithUndo` (softDelete + "Deshacer").
 */
export function useConfirmDraft(householdId: string | undefined) {
  const invalidate = useInvalidateAfterTransactionWrite(householdId);
  return async (id: string) => {
    const confirmed = await transactionsRepo.confirmDraft(id);
    invalidate();
    return confirmed;
  };
}
