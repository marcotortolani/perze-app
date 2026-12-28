import { isSpendableAccount } from "@/lib/analytics/balances";
import type { AccountRow } from "@/lib/db/schema";

/**
 * Orden de cuentas para mostrar: agrupadas por moneda —la moneda base del
 * household primero, después alfabético, mismo criterio que ya usa
 * `AccountsListContent.tsx` (`/accounts`)— y dentro de cada grupo por
 * `sortOrder`, que es el orden que el usuario define con el drag&drop en
 * esa misma pantalla, con el nombre como desempate estable.
 *
 * `sortOrder` SOLO tiene significado DENTRO de un grupo de moneda:
 * `reorderedSortOrders` lo reinicia en 0 en cada
 * grupo por separado, así que comparar `sortOrder` cruzando monedas
 * distintas no significaría nada — por eso la comparación de moneda va
 * primero y corta ahí.
 */
export function compareAccountsForDisplay(baseCurrency: string) {
  return (a: AccountRow, b: AccountRow): number => {
    if (a.currencyCode !== b.currencyCode) {
      if (a.currencyCode === baseCurrency) return -1;
      if (b.currencyCode === baseCurrency) return 1;
      return a.currencyCode.localeCompare(b.currencyCode);
    }
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.name.localeCompare(b.name);
  };
}

/** `sortOrder` nuevo de las cuentas que cambian al mover `group[fromIndex]` a `toIndex`. `group` viene en el orden en que se ve. */
export function reorderedSortOrders(group: readonly AccountRow[], fromIndex: number, toIndex: number): Map<string, number> {
  const next = [...group];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) return new Map();
  next.splice(toIndex, 0, moved);
  return new Map(next.flatMap((a, i) => (a.sortOrder === i ? [] : [[a.id, i] as const])));
}

/**
 * Separa las cuentas del home: el carrusel (liquidez) y las tarjetas. Las
 * `payable` (pasivos de Facturación) no son ninguna de las dos: se ven en
 * Cuentas y en Facturación, nunca en el carrusel.
 */
export function splitHomeAccounts<T extends AccountRow>(accounts: readonly T[], baseCurrency: string): { liquidityAccounts: T[]; creditCardAccounts: T[] } {
  return {
    liquidityAccounts: accounts.filter((a) => a.kind !== "credit_card" && isSpendableAccount(a)).sort(compareAccountsForDisplay(baseCurrency)),
    creditCardAccounts: accounts.filter((a) => a.kind === "credit_card"),
  };
}
