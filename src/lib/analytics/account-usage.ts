import type { AccountRow, TransactionRow } from "@/lib/db/schema";
import { isSpendableAccount } from "./balances";

/** `invoiceId` es opcional para que los callers con un `Pick` más chico sigan compilando; ausente = no es una pata. */
type UsageTransaction = Pick<TransactionRow, "accountId" | "createdAt"> & Partial<Pick<TransactionRow, "invoiceId">>;

const USAGE_WINDOW_DAYS = 90;

export interface AccountUsage {
  accountId: string;
  count: number;
  lastCreatedAt: string;
}

/**
 * Conteo de uso real por cuenta — espejo de `countCategoryUsage`
 * (`category-usage.ts`), pero ordenado por `createdAt` del movimiento, no
 * por `occurredAt`. Para "la última cuenta usada" importa cuándo la
 * persona tocó el botón de guardar, no la fecha que le puso al gasto: una
 * carga tardía con fecha atrasada no debe hacer "saltar" el default a otra
 * cuenta (era exactamente el bug reportado en `/add`).
 */
export function countAccountUsage(
  transactions: Pick<TransactionRow, "accountId" | "createdAt">[],
  opts?: { since?: string }
): AccountUsage[] {
  const byAccount = new Map<string, AccountUsage>();
  for (const tx of transactions) {
    if (opts?.since && tx.createdAt < opts.since) continue;
    const existing = byAccount.get(tx.accountId);
    if (!existing) {
      byAccount.set(tx.accountId, { accountId: tx.accountId, count: 1, lastCreatedAt: tx.createdAt });
    } else {
      existing.count += 1;
      if (tx.createdAt > existing.lastCreatedAt) existing.lastCreatedAt = tx.createdAt;
    }
  }
  return [...byAccount.values()].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (a.lastCreatedAt !== b.lastCreatedAt) return a.lastCreatedAt < b.lastCreatedAt ? 1 : -1;
    return a.accountId < b.accountId ? -1 : 1;
  });
}

/**
 * Cuentas activas ordenadas por uso real, con relleno por `sortOrder` para
 * garantizar siempre `limit` filas. Excluye archivadas siempre — una
 * cuenta que ya no se usa no debe aparecer como "más usada" ni como
 * default silencioso.
 */
export function rankAccountsByUsage(accounts: AccountRow[], usage: AccountUsage[], opts: { limit: number }): AccountRow[] {
  const active = accounts.filter((a) => a.archivedAt === null && isSpendableAccount(a));
  const byId = new Map(active.map((a) => [a.id, a]));
  const ranked: AccountRow[] = [];
  const seen = new Set<string>();

  for (const u of usage) {
    const account = byId.get(u.accountId);
    if (!account || seen.has(account.id)) continue;
    ranked.push(account);
    seen.add(account.id);
    if (ranked.length >= opts.limit) return ranked;
  }

  const bySortOrder = [...active].sort((a, b) => a.sortOrder - b.sortOrder);
  for (const account of bySortOrder) {
    if (seen.has(account.id)) continue;
    ranked.push(account);
    seen.add(account.id);
    if (ranked.length >= opts.limit) break;
  }
  return ranked;
}

/**
 * Conveniencia: cuenta con la ventana de 90 días y, si da menos cuentas
 * distintas que `limit`, recalcula sin ventana (histórico completo) antes
 * de rankear — mismo criterio que `rankRecentCategoriesByUsage`.
 */
export function rankRecentAccountsByUsage(
  accounts: AccountRow[],
  transactions: Pick<TransactionRow, "accountId" | "createdAt">[],
  opts: { limit: number; now: Date }
): AccountRow[] {
  const since = new Date(opts.now.getTime() - USAGE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const recentUsage = countAccountUsage(transactions, { since });
  const distinctRecent = new Set(recentUsage.map((u) => u.accountId)).size;
  const usage = distinctRecent >= opts.limit ? recentUsage : countAccountUsage(transactions);
  return rankAccountsByUsage(accounts, usage, { limit: opts.limit });
}

/**
 * La cuenta "última usada" para el default de `/add` — el movimiento no
 * borrado con `createdAt` más reciente, cayendo a la primera cuenta activa
 * por `sortOrder` cuando no hay ninguna (household nuevo o esa cuenta ya
 * no existe). Ignora las cuentas `payable` y los movimientos con `invoiceId`. Mismo criterio de `createdAt` que el resto de este archivo:
 * la fecha que el usuario le puso al gasto (`occurredAt`) no cuenta acá.
 */
export function lastUsedAccount(accounts: AccountRow[], transactions: UsageTransaction[]): AccountRow | undefined {
  const active = accounts.filter((a) => a.archivedAt === null && isSpendableAccount(a));
  let lastId: string | undefined;
  let lastCreatedAt = "";
  for (const tx of transactions) {
    // Las patas de una factura las genera Facturación al cobrar: no dicen qué cuenta usa la persona al cargar.
    if (tx.invoiceId != null) continue;
    if (tx.createdAt > lastCreatedAt) {
      lastCreatedAt = tx.createdAt;
      lastId = tx.accountId;
    }
  }
  const fromUsage = lastId ? active.find((a) => a.id === lastId) : undefined;
  if (fromUsage) return fromUsage;
  return [...active].sort((a, b) => a.sortOrder - b.sortOrder)[0];
}

/**
 * Moneda en que se cargó el último gasto/ingreso de una cuenta — la
 * `originalCurrency` si el usuario tipeó en otra moneda, o la de la cuenta
 * (`currencyCode`) si no. Ordena por `createdAt`, no por `occurredAt`, por el
 * mismo motivo que el resto de este archivo: una carga con fecha atrasada no
 * debe hacer "saltar" el default. Solo cuentan gasto e ingreso: una
 * transferencia, un ajuste o una compra de instrumento no dicen en qué moneda
 * le gusta a la persona cargar sus gastos. `null` = sin historial; el caller
 * cae a la moneda de la cuenta.
 */
export function lastCaptureCurrencyFor(
  accountId: string,
  transactions: Pick<TransactionRow, "accountId" | "createdAt" | "kind" | "currencyCode" | "originalCurrency" | "deletedAt">[]
): string | null {
  let lastCreatedAt = "";
  let currency: string | null = null;
  for (const tx of transactions) {
    if (tx.accountId !== accountId || tx.deletedAt !== null) continue;
    if (tx.kind !== "expense" && tx.kind !== "income") continue;
    if (tx.createdAt > lastCreatedAt) {
      lastCreatedAt = tx.createdAt;
      currency = tx.originalCurrency ?? tx.currencyCode;
    }
  }
  return currency;
}
