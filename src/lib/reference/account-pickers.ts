import { isSpendableAccount, LIABILITY_ACCOUNT_KINDS } from "@/lib/analytics/balances";
import type { AccountRow } from "@/lib/db/schema";

/**
 * Listas de cuentas que ofrecen los selectores fuera de la captura. Todas
 * dejan afuera las `payable` (pasivos de Facturación): solo Facturación las
 * mueve. Viven acá, y no inline en cada pantalla, para poder probarlas.
 */

/** Cuenta de un recurrente. */
export function recurringAccountOptions<T extends Pick<AccountRow, "kind">>(accounts: readonly T[]): T[] {
  return accounts.filter(isSpendableAccount);
}

/** Cuenta de reserva de un recurrente: cualquier gastable salvo la principal. */
export function recurringFallbackOptions<T extends Pick<AccountRow, "id" | "kind">>(accounts: readonly T[], accountId: string | null): T[] {
  return accounts.filter((a) => a.id !== accountId && isSpendableAccount(a));
}

/** Cuenta vinculada a una meta. */
export function goalAccountOptions<T extends Pick<AccountRow, "kind" | "archivedAt">>(accounts: readonly T[]): T[] {
  return accounts.filter((a) => a.archivedAt === null && isSpendableAccount(a));
}

/** Cuenta de destino de un import CSV. */
export function importAccountOptions<T extends Pick<AccountRow, "kind">>(accounts: readonly T[]): T[] {
  return accounts.filter(isSpendableAccount);
}

/** Cuentas en la moneda dicha por voz; con una sola, la captura la elige sola. */
export function voiceCurrencyMatches<T extends Pick<AccountRow, "kind" | "currencyCode">>(accounts: readonly T[], currencyCode: string): T[] {
  return accounts.filter((a) => a.currencyCode === currencyCode && isSpendableAccount(a));
}

/** ¿Se puede vincular esta cuenta a una deuda? Un plan de cuotas admite cualquiera; un préstamo, un pasivo gastable. */
export function isDebtLinkableAccount(account: Pick<AccountRow, "kind">, isPlan: boolean): boolean {
  return isPlan || (LIABILITY_ACCOUNT_KINDS.has(account.kind) && isSpendableAccount(account));
}

/** Selector de cuenta vinculada de una deuda (alta y edición). */
export function debtLinkAccountOptions<T extends Pick<AccountRow, "kind" | "archivedAt">>(accounts: readonly T[], isPlan: boolean): T[] {
  return accounts.filter((a) => a.archivedAt === null && isDebtLinkableAccount(a, isPlan));
}
