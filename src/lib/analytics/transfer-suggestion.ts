import { lastUsedAccount } from "@/lib/analytics/account-usage";
import { isSpendableAccount } from "@/lib/analytics/balances";
import type { AccountRow, TransactionRow } from "@/lib/db/schema";

export type TransferHistoryItem = Pick<TransactionRow, "kind" | "accountId" | "counterAccountId" | "createdAt" | "deletedAt"> & Partial<Pick<TransactionRow, "invoiceId">>;

/**
 * Destino sugerido para una transferencia nueva desde `originId`.
 *
 * 1. El destino más frecuente entre las transferencias que salieron de ese origen
 *    (empate: gana el par cargado más recientemente).
 * 2. Si ese origen no tiene historial, el destino de la última transferencia.
 * 3. Si no hay ninguna, `undefined` (queda vacío, como antes).
 *
 * Ordena por `createdAt` (cuándo se cargó), no por `occurredAt`, por el mismo
 * motivo que `lastUsedAccount`: una carga con fecha atrasada no debe hacer
 * "saltar" la sugerencia. Nunca devuelve el propio origen ni una cuenta
 * archivada o inexistente — una sugerencia inválida sería peor que ninguna.
 */
export function suggestTransferDestination(accounts: AccountRow[], transactions: TransferHistoryItem[], originId: string): AccountRow | undefined {
  const activeById = new Map(accounts.filter((a) => a.archivedAt === null && isSpendableAccount(a)).map((a) => [a.id, a]));
  const isValidDestination = (id: string | null): id is string => id !== null && id !== originId && activeById.has(id);

  const transfers = transactions.filter((tx) => tx.kind === "transfer" && tx.deletedAt === null && isValidDestination(tx.counterAccountId));

  const pairs = new Map<string, { count: number; lastCreatedAt: string }>();
  let latest: TransferHistoryItem | undefined;
  for (const tx of transfers) {
    if (!latest || tx.createdAt > latest.createdAt) latest = tx;
    if (tx.accountId !== originId) continue;
    const dest = tx.counterAccountId as string;
    const entry = pairs.get(dest);
    if (!entry) pairs.set(dest, { count: 1, lastCreatedAt: tx.createdAt });
    else {
      entry.count += 1;
      if (tx.createdAt > entry.lastCreatedAt) entry.lastCreatedAt = tx.createdAt;
    }
  }

  let bestId: string | undefined;
  let best: { count: number; lastCreatedAt: string } | undefined;
  for (const [id, entry] of pairs) {
    if (!best || entry.count > best.count || (entry.count === best.count && entry.lastCreatedAt > best.lastCreatedAt)) {
      best = entry;
      bestId = id;
    }
  }
  if (bestId) return activeById.get(bestId);
  return latest?.counterAccountId ? activeById.get(latest.counterAccountId) : undefined;
}

/**
 * Origen sugerido para una transferencia nueva: la última cuenta usada
 * (`lastUsedAccount`), sin proponer la que ya es el destino.
 *
 * En un flujo precargado ("pagar tarjeta" y similares) devuelve `undefined`:
 * ahí el pedido es justamente dejar el origen sin elegir, porque de qué
 * cuenta sale la plata es una decisión real y el flujo ya fijó el destino.
 */
export function resolveTransferOrigin(
  accounts: AccountRow[],
  transactions: Pick<TransferHistoryItem, "accountId" | "createdAt" | "invoiceId">[],
  counterAccountId: string | null,
  preloaded: boolean
): AccountRow | undefined {
  if (preloaded) return undefined;
  return lastUsedAccount(
    accounts.filter((a) => a.id !== counterAccountId),
    transactions
  );
}

/**
 * Qué escribir al borrador de una transferencia (o `null` si nada).
 *
 * - Sin origen: el origen sugerido (`resolveTransferOrigin`); en un flujo
 *   precargado, nada.
 * - Con origen: el destino sugerido, solo mientras el destino sea el que
 *   sugerimos nosotros (`suggestedCounterId`) o esté vacío. Uno elegido a
 *   mano, o traído por el prefill, no se pisa. En un flujo precargado un
 *   destino vacío tampoco se sugiere: solo vale el que trae el prefill.
 */
export function resolveTransferDefaults(args: {
  accounts: AccountRow[];
  transactions: TransferHistoryItem[];
  accountId: string | null;
  counterAccountId: string | null;
  suggestedCounterId: string | null;
  preloaded: boolean;
}): { accountId: string } | { counterAccountId: string | null } | null {
  const { accounts, transactions, accountId, counterAccountId, suggestedCounterId, preloaded } = args;
  if (!accountId) {
    const origin = resolveTransferOrigin(accounts, transactions, counterAccountId, preloaded);
    return origin ? { accountId: origin.id } : null;
  }
  const untouched = (counterAccountId === null && !preloaded) || (counterAccountId !== null && counterAccountId === suggestedCounterId);
  if (!untouched) return null;
  const next = suggestTransferDestination(accounts, transactions, accountId)?.id ?? null;
  return next === counterAccountId ? null : { counterAccountId: next };
}

/**
 * Cuentas del selector de origen. El destino solo se excluye en una
 * transferencia: fuera de ella un `counterAccountId` viejo no debe hacer
 * desaparecer una cuenta del selector de un gasto o ingreso.
 */
export function sourcePickerAccounts(accounts: AccountRow[], kind: "expense" | "income" | "transfer", counterAccountId: string | null): AccountRow[] {
  const spendable = accounts.filter(isSpendableAccount);
  return kind === "transfer" ? spendable.filter((a) => a.id !== counterAccountId) : spendable;
}

/** Cuentas del selector de destino de una transferencia: sin el origen y sin pasivos de Facturación. */
export function destinationPickerAccounts(accounts: AccountRow[], originId: string | null): AccountRow[] {
  return accounts.filter((a) => a.id !== originId && isSpendableAccount(a));
}
