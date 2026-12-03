"use client";

import { useQuery } from "@tanstack/react-query";
import { getDb } from "@/lib/db/client";
import type { Visibility } from "@/lib/db/schema";

/**
 * Facturación — una cuenta con facturas que cobran en ella no puede pasar a privada (#069): las facturas
 * exigen cuenta compartida (`invoices_update` hace un `EXISTS` sobre la cuenta) y, con la cuenta privada,
 * el UPDATE de cualquier otro miembro fallaría con 42501. Mejor frenarlo en el formulario con una salida.
 */
export function visibilityChangeBlocked(next: Visibility, hasInvoices: boolean): boolean {
  return hasInvoices && next !== "household";
}

/**
 * Se lee Dexie directo (`db.invoices`) en vez de `invoicesRepo`: el formulario de cuenta vive en el bundle
 * principal y no tiene que bajar el chunk de Facturación (ni su cobro) con el módulo apagado. Se consulta igual
 * con el módulo apagado: las facturas siguen existiendo y la cuenta sigue sin poder volverse privada. Misma
 * regla que `invoicesRepo.hasInvoicesForAccount` (facturas no borradas que cobran en la cuenta).
 */
export async function accountHasInvoices(accountId: string): Promise<boolean> {
  const rows = await getDb().invoices.where("accountId").equals(accountId).toArray();
  return rows.some((i) => i.deletedAt === null);
}

export function useAccountHasInvoices(accountId: string | undefined, enabled: boolean): boolean {
  const { data } = useQuery({
    queryKey: ["invoice-account-usage", accountId ?? ""] as const,
    queryFn: () => accountHasInvoices(accountId!),
    enabled: enabled && !!accountId,
  });
  return data === true;
}

/** Cantidad de facturas vivas del hogar, para la advertencia de apagar el módulo. Dexie directo, igual que arriba. */
export function useInvoiceCount(householdId: string | undefined): number {
  const { data } = useQuery({
    queryKey: ["invoice-count", householdId ?? ""] as const,
    queryFn: async () => {
      const rows = await getDb().invoices.where("householdId").equals(householdId!).toArray();
      return rows.filter((i) => i.deletedAt === null).length;
    },
    enabled: !!householdId,
  });
  return data ?? 0;
}
