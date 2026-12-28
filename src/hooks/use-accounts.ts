"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { accountsRepo } from "@/lib/repos/accounts-repo";
import { reorderedSortOrders } from "@/lib/reference/account-order";
import type { AccountRow } from "@/lib/db/schema";

export function accountsKey(householdId: string) {
  return ["accounts", householdId] as const;
}

export function useAccounts(householdId: string | undefined) {
  return useQuery({
    queryKey: accountsKey(householdId ?? ""),
    queryFn: () => accountsRepo.list(householdId!),
    enabled: !!householdId,
  });
}

export function useInvalidateAccounts(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return () => householdId && queryClient.invalidateQueries({ queryKey: accountsKey(householdId), refetchType: "all" });
}

/**
 * CON-E01: mueve una cuenta dentro de su grupo de moneda y persiste el
 * `sortOrder` de las que cambiaron. El caché se actualiza antes de escribir:
 * si no, al soltar la fila vuelve a su lugar viejo hasta el refetch.
 */
export function useReorderAccounts(householdId: string | undefined) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateAccounts(householdId);
  return async (group: AccountRow[], fromIndex: number, toIndex: number): Promise<void> => {
    if (!householdId) return;
    const changes = reorderedSortOrders(group, fromIndex, toIndex);
    queryClient.setQueryData<AccountRow[]>(accountsKey(householdId), (rows) =>
      rows?.map((a) => {
        const sortOrder = changes.get(a.id);
        return sortOrder === undefined ? a : { ...a, sortOrder };
      })
    );
    try {
      await Promise.all([...changes].map(([id, sortOrder]) => accountsRepo.update(id, { sortOrder })));
    } finally {
      invalidate();
    }
  };
}

export function accountKey(id: string) {
  return ["account", id] as const;
}

export function useAccount(id: string | undefined) {
  return useQuery({
    queryKey: accountKey(id ?? ""),
    // `?? ""`: `enabled: false` deja el queryFn sin correr, pero React
    // Query igual exige que la función tipe un resultado no-`undefined`.
    queryFn: () => accountsRepo.get(id ?? ""),
    enabled: !!id,
  });
}

/**
 * Invalida el detalle de UNA cuenta puntual — `useInvalidateAccounts` (la
 * lista) no alcanza a esto: son dos query keys distintas (`["accounts",
 * householdId]` vs `["account", id]`). Sin esto, archivar/desarchivar una
 * cuenta y volver a abrir la MISMA cuenta seguía mostrando el estado
 * viejo (p. ej. el botón "Archivar" en vez de "Desarchivar") hasta un
 * reload manual.
 */
export function useInvalidateAccount(id: string | undefined) {
  const queryClient = useQueryClient();
  return () => id && queryClient.invalidateQueries({ queryKey: accountKey(id), refetchType: "all" });
}
